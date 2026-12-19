import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models.tables import User, YouTubeComment, YouTubeComplaint, YouTubeEvidence, YouTubeScan
from ..security import get_current_user, require_admin
from ..services.bert_service import classify_youtube_comment
from ..services.blockchain_service import register_evidence_on_chain

router = APIRouter()

YOUTUBE_COMMENT_THREADS_URL = "https://www.googleapis.com/youtube/v3/commentThreads"
VIDEO_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")


class YouTubeFetchRequest(BaseModel):
    video_input: str = Field(..., min_length=5, max_length=300)
    page_token: Optional[str] = None
    max_results: int = Field(default=25, ge=1, le=50)


class YouTubeComplaintRequest(BaseModel):
    case_id: str = Field(..., min_length=4, max_length=32)
    reason: str = Field(..., min_length=8, max_length=500)


class YouTubeComplaintStatusRequest(BaseModel):
    status: str
    reviewer_notes: str = ""


def extract_video_id(raw_input: str) -> Optional[str]:
    trimmed = raw_input.strip()
    if VIDEO_ID_RE.match(trimmed):
        return trimmed
    parsed = urlparse(trimmed)
    host = parsed.netloc.lower().replace("www.", "")
    if host == "youtu.be":
        candidate = parsed.path.strip("/").split("/")[0]
        return candidate if VIDEO_ID_RE.match(candidate) else None
    if host in {"youtube.com", "m.youtube.com", "music.youtube.com"}:
        v_param = parse_qs(parsed.query).get("v", [None])[0]
        if v_param and VIDEO_ID_RE.match(v_param):
            return v_param
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) >= 2 and parts[0] in {"shorts", "embed", "live"}:
            return parts[1] if VIDEO_ID_RE.match(parts[1]) else None
    return None


@router.get("/status")
def youtube_status():
    return {
        "configured": bool(settings.YOUTUBE_API_KEY and settings.YOUTUBE_API_KEY != "MY_YOUTUBE_API_KEY"),
        "endpoint": YOUTUBE_COMMENT_THREADS_URL,
        "retention_days": settings.YOUTUBE_RETENTION_DAYS,
    }


@router.post("/fetch")
def fetch_and_analyze_youtube_comments(
    payload: YouTubeFetchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not settings.YOUTUBE_API_KEY or settings.YOUTUBE_API_KEY == "MY_YOUTUBE_API_KEY":
        raise HTTPException(
            status_code=503,
            detail="YOUTUBE_API_KEY is not configured in backend environment variables.",
        )

    video_id = extract_video_id(payload.video_input)
    if not video_id:
        raise HTTPException(status_code=400, detail="Invalid YouTube video URL or 11-character video ID.")

    params = {
        "part": "snippet,replies",
        "videoId": video_id,
        "maxResults": str(payload.max_results),
        "textFormat": "plainText",
        "order": "relevance",
        "key": settings.YOUTUBE_API_KEY,
    }
    if payload.page_token:
        params["pageToken"] = payload.page_token

    req = Request(f"{YOUTUBE_COMMENT_THREADS_URL}?{urlencode(params)}", headers={"Accept": "application/json"})
    try:
        with urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        body = json.loads(exc.read().decode("utf-8") or "{}")
        reason = ((body.get("error") or {}).get("errors") or [{}])[0].get("reason", "")
        if reason in {"quotaExceeded", "dailyLimitExceeded"}:
            raise HTTPException(status_code=429, detail="YouTube Data API v3 quota exceeded.")
        if reason == "commentsDisabled":
            raise HTTPException(status_code=403, detail="Comments are disabled on this video.")
        if reason == "videoNotFound" or exc.code == 404:
            raise HTTPException(status_code=404, detail="YouTube video not found.")
        raise HTTPException(status_code=exc.code, detail=body.get("error", {}).get("message", "YouTube API error."))

    video_url = f"https://www.youtube.com/watch?v={video_id}"
    now = datetime.now(timezone.utc)
    scan = YouTubeScan(
        video_id=video_id,
        video_url=video_url,
        requested_by_user_id=current_user.id,
        retention_expires_at=now + timedelta(days=settings.YOUTUBE_RETENTION_DAYS),
        next_page_token=data.get("nextPageToken"),
    )
    db.add(scan)
    db.flush()

    extracted = []
    for item in data.get("items", []):
        top = (item.get("snippet") or {}).get("topLevelComment") or {}
        top_snip = top.get("snippet") or {}
        if top.get("id") and top_snip.get("textDisplay"):
            extracted.append((top["id"], None, top_snip))
        for reply in (item.get("replies") or {}).get("comments", []):
            r_snip = reply.get("snippet") or {}
            if reply.get("id") and r_snip.get("textDisplay"):
                extracted.append((reply["id"], r_snip.get("parentId") or top.get("id"), r_snip))

    flagged_count = 0
    for yt_comment_id, parent_id, snip in extracted:
        text = (snip.get("textOriginal") or snip.get("textDisplay") or "")[:3000]
        cls = classify_youtube_comment(text)
        if cls["is_harmful"]:
            flagged_count += 1

        published_at = datetime.fromisoformat(snip.get("publishedAt", now.isoformat()).replace("Z", "+00:00"))
        row = YouTubeComment(
            scan_id=scan.id,
            youtube_comment_id=yt_comment_id,
            parent_comment_id=parent_id,
            video_id=video_id,
            video_url=video_url,
            author_display_name=snip.get("authorDisplayName", "Unknown Channel"),
            author_channel_id=(snip.get("authorChannelId") or {}).get("value", ""),
            author_channel_url=snip.get("authorChannelUrl", ""),
            comment_text=text,
            published_at=published_at,
            collected_at=now,
            ai_category=cls["category"],
            confidence=cls["confidence"],
            severity=cls["severity"],
            is_harmful=cls["is_harmful"],
            reason=cls["reason"],
            model_version=cls["model_version"],
        )
        db.add(row)
        db.flush()

        if cls["is_harmful"]:
            case_id = f"YT-2026-{1000 + row.id}"
            canonical = {
                "ai_category": cls["category"],
                "case_id": case_id,
                "channel_display_name": row.author_display_name,
                "channel_id": row.author_channel_id,
                "collected_at": now.isoformat(),
                "comment_text": text,
                "confidence": round(float(cls["confidence"]), 4),
                "original_published_at": published_at.isoformat(),
                "severity": cls["severity"],
                "video_id": video_id,
                "video_url": video_url,
                "youtube_comment_id": yt_comment_id,
            }
            sha256_hash = hashlib.sha256(json.dumps(canonical, sort_keys=True).encode("utf-8")).hexdigest()
            db.add(
                YouTubeEvidence(
                    case_id=case_id,
                    youtube_comment_row_id=row.id,
                    youtube_comment_id=yt_comment_id,
                    video_id=video_id,
                    video_url=video_url,
                    channel_display_name=row.author_display_name,
                    channel_id=row.author_channel_id,
                    comment_text=text,
                    original_published_at=published_at,
                    collected_at=now,
                    ai_category=cls["category"],
                    confidence=cls["confidence"],
                    severity=cls["severity"],
                    reason=cls["reason"],
                    canonical_payload=canonical,
                    sha256_hash=sha256_hash,
                )
            )

    scan.total_fetched = len(extracted)
    scan.flagged_count = flagged_count
    db.commit()

    return {
        "scan_id": scan.id,
        "video_id": video_id,
        "total_fetched": len(extracted),
        "flagged_count": flagged_count,
        "next_page_token": scan.next_page_token,
    }


@router.post("/complaints")
def submit_youtube_complaint(
    payload: YouTubeComplaintRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ev = db.query(YouTubeEvidence).filter(YouTubeEvidence.case_id == payload.case_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="YouTube evidence case not found.")

    complaint_id = f"CMP-YT-{2000 + ev.id}"
    receipt = register_evidence_on_chain(complaint_id, ev.sha256_hash)
    ev.tx_hash = receipt["tx_hash"]
    ev.block_number = receipt["block_number"]
    ev.chain_mode = receipt["chain_mode"]

    comp = YouTubeComplaint(
        complaint_id=complaint_id,
        case_id=ev.case_id,
        reporter_user_id=current_user.id,
        youtube_evidence_id=ev.id,
        reason=payload.reason,
        status="Submitted",
        tx_hash=receipt["tx_hash"],
        block_number=receipt["block_number"],
        chain_mode=receipt["chain_mode"],
    )
    db.add(comp)
    db.commit()
    return {"complaint_id": complaint_id, "status": comp.status, "tx_hash": comp.tx_hash}


@router.post("/complaints/{complaint_id}/status")
def update_youtube_complaint_status(
    complaint_id: str,
    payload: YouTubeComplaintStatusRequest,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    allowed = {"Submitted", "Under Review", "Verified", "Resolved", "Rejected"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid complaint status.")
    comp = db.query(YouTubeComplaint).filter(YouTubeComplaint.complaint_id == complaint_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="YouTube complaint not found.")
    comp.status = payload.status
    comp.reviewer_notes = payload.reviewer_notes
    comp.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "complaint_id": complaint_id, "status": comp.status}
