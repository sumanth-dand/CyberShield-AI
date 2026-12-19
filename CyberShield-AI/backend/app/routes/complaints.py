from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import AdminReview, Complaint, Detection, Evidence, Post, User
from ..schemas.dto import ComplaintCreateRequest
from ..security import get_current_user
from ..services.blockchain_service import verify_hash_on_ganache
from ..services.pdf_service import generate_evidence_pdf

router = APIRouter()


@router.post("", status_code=status.HTTP_201_CREATED)
def create_complaint(
    payload: ComplaintCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    evidence = db.query(Evidence).filter(Evidence.comment_id == payload.comment_id).first()
    if not evidence:
        raise HTTPException(status_code=404, detail="No flagged evidence record exists for this comment")
    if db.query(Complaint).filter(Complaint.case_id == evidence.case_id).first():
        raise HTTPException(status_code=409, detail="Complaint already exists for this case")

    complaint = Complaint(
        case_id=evidence.case_id,
        reporter_user_id=current_user.id,
        evidence_id=evidence.id,
        reason=payload.reason,
        status="pending_review",
    )
    db.add(complaint)
    db.commit()
    db.refresh(complaint)
    return complaint


@router.get("")
def list_complaints(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role == "admin":
        return db.query(Complaint).order_by(Complaint.created_at.desc()).all()
    return db.query(Complaint).filter(Complaint.reporter_user_id == current_user.id).order_by(Complaint.created_at.desc()).all()


@router.get("/{case_id}/pdf")
def download_complaint_pdf(case_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    evidence = db.query(Evidence).filter(Evidence.case_id == case_id).first()
    if not evidence:
        raise HTTPException(status_code=404, detail="Case not found")
    detection = db.query(Detection).filter(Detection.id == evidence.detection_id).first()
    if not detection or detection.review_status != "approved":
        raise HTTPException(status_code=400, detail="PDF report available only after admin approval")

    post = db.query(Post).filter(Post.id == evidence.post_id).first()
    review = db.query(AdminReview).filter(AdminReview.case_id == case_id).order_by(AdminReview.reviewed_at.desc()).first()
    chain_check = verify_hash_on_ganache(case_id, evidence.sha256_hash)

    pdf_bytes = generate_evidence_pdf(
        {
            "case_id": case_id,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "public_username": evidence.public_username,
            "post_id": evidence.post_id,
            "post_title": post.title if post else "Post Reference",
            "original_comment": evidence.comment_snapshot,
            "category": evidence.category,
            "confidence": float(evidence.confidence),
            "sha256_hash": evidence.sha256_hash,
            "tx_hash": evidence.tx_hash,
            "blockchain_verified": chain_check["matches"],
            "admin_decision": review.decision if review else "approved",
            "admin_notes": review.notes if review else "",
        }
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="CyberShield_Evidence_{case_id}.pdf"'},
    )
