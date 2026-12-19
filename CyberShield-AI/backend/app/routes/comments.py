from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import AuditLog, Comment, Detection, Evidence, Post, User
from ..schemas.dto import CommentCreateRequest
from ..security import get_current_user
from ..services.bert_service import classify_text
from ..services.blockchain_service import register_hash_on_ganache
from ..services.hashing_service import compute_canonical_sha256

router = APIRouter()


@router.post("/comments", status_code=status.HTTP_201_CREATED)
def create_comment(
    payload: CommentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(Post).filter(Post.id == payload.post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")

    now = datetime.now(timezone.utc)
    comment = Comment(post_id=payload.post_id, user_id=current_user.id, content=payload.content, created_at=now)
    db.add(comment)
    db.flush()

    category, confidence, is_flagged, model_version = classify_text(payload.content)
    detection = Detection(
        comment_id=comment.id,
        category=category,
        confidence=confidence,
        is_flagged=is_flagged,
        model_version=model_version,
        review_status="pending_review" if is_flagged else "not_required",
        detected_at=now,
    )
    db.add(detection)
    db.flush()

    evidence_record = None
    if is_flagged:
        count = db.query(Evidence).count()
        case_id = f"CS-2026-{1001 + count}"
        canonical_obj, sha256_hash = compute_canonical_sha256(
            case_id=case_id,
            comment_id=comment.id,
            post_id=payload.post_id,
            public_username=current_user.username,
            comment_snapshot=payload.content,
            category=category,
            confidence=confidence,
            evidence_timestamp=now.isoformat(),
        )
        chain_res = register_hash_on_ganache(case_id, sha256_hash)
        evidence_record = Evidence(
            case_id=case_id,
            comment_id=comment.id,
            post_id=payload.post_id,
            detection_id=detection.id,
            public_username=current_user.username,
            comment_snapshot=payload.content,
            category=category,
            confidence=confidence,
            evidence_timestamp=now,
            canonical_payload=canonical_obj,
            sha256_hash=sha256_hash,
            tx_hash=chain_res["tx_hash"],
            block_number=chain_res["block_number"],
            blockchain_status="registered",
        )
        db.add(evidence_record)
        db.add(
            AuditLog(
                actor_user_id=current_user.id,
                actor_username=current_user.username,
                action="AUTO_EVIDENCE_CREATED",
                target_type="evidence",
                target_id=case_id,
                details=f"Flagged as {category} ({confidence:.2%}) and anchored on Ganache.",
            )
        )

    db.commit()
    return {"comment_id": comment.id, "detection": {"category": category, "confidence": confidence, "is_flagged": is_flagged}, "case_id": evidence_record.case_id if evidence_record else None}


@router.get("/posts/{post_id}/comments")
def list_post_comments(post_id: int, db: Session = Depends(get_db)):
    return db.query(Comment).filter(Comment.post_id == post_id).order_by(Comment.created_at.asc()).all()
