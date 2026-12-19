from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import AdminReview, AuditLog, Comment, Complaint, Detection, Evidence, Post, User
from ..schemas.dto import AdminReviewRequest
from ..security import require_admin

router = APIRouter()


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    return {
        "total_users": db.query(User).count(),
        "total_posts": db.query(Post).count(),
        "total_comments_analyzed": db.query(Detection).count(),
        "total_flagged_comments": db.query(Detection).filter(Detection.is_flagged.is_(True)).count(),
        "pending_cases": db.query(Detection).filter(Detection.review_status == "pending_review").count(),
        "approved_cases": db.query(Detection).filter(Detection.review_status == "approved").count(),
        "rejected_cases": db.query(Detection).filter(Detection.review_status == "rejected").count(),
        "blockchain_records": db.query(Evidence).count(),
    }


@router.get("/cases")
def list_cases(db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    return db.query(Evidence).order_by(Evidence.created_at.desc()).all()


@router.post("/cases/{case_id}/review")
def review_case(
    case_id: str,
    payload: AdminReviewRequest,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    evidence = db.query(Evidence).filter(Evidence.case_id == case_id).first()
    if not evidence:
        raise HTTPException(status_code=404, detail="Evidence case not found")

    now = datetime.now(timezone.utc)
    detection = db.query(Detection).filter(Detection.id == evidence.detection_id).first()
    if detection:
        detection.review_status = payload.decision

    complaint = db.query(Complaint).filter(Complaint.case_id == case_id).first()
    if complaint:
        complaint.status = payload.decision
        complaint.updated_at = now

    db.add(
        AdminReview(
            case_id=case_id,
            admin_user_id=admin_user.id,
            decision=payload.decision,
            notes=payload.notes,
            reviewed_at=now,
        )
    )
    db.add(
        AuditLog(
            actor_user_id=admin_user.id,
            actor_username=admin_user.username,
            action=f"CASE_{payload.decision.upper()}",
            target_type="evidence",
            target_id=case_id,
            details=payload.notes,
        )
    )
    db.commit()
    return {"case_id": case_id, "decision": payload.decision, "reviewed_at": now.isoformat()}
