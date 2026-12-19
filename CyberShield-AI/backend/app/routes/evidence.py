from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import Evidence
from ..services.blockchain_service import verify_hash_on_ganache
from ..services.hashing_service import compute_canonical_sha256

router = APIRouter()


@router.get("/{case_id}")
def get_evidence(case_id: str, db: Session = Depends(get_db)):
    record = db.query(Evidence).filter(Evidence.case_id == case_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Evidence case not found")
    return record


@router.post("/{case_id}/verify")
def verify_evidence(case_id: str, db: Session = Depends(get_db)):
    record = db.query(Evidence).filter(Evidence.case_id == case_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Evidence case not found")

    _, recomputed_hash = compute_canonical_sha256(
        case_id=record.case_id,
        comment_id=record.comment_id,
        post_id=record.post_id,
        public_username=record.public_username,
        comment_snapshot=record.comment_snapshot,
        category=record.category,
        confidence=float(record.confidence),
        evidence_timestamp=record.evidence_timestamp.isoformat(),
    )
    chain_check = verify_hash_on_ganache(record.case_id, recomputed_hash)
    return {
        "case_id": record.case_id,
        "hash_matches": recomputed_hash == record.sha256_hash,
        "recomputed_hash": recomputed_hash,
        "stored_hash": record.sha256_hash,
        "blockchain_verified": chain_check["matches"],
        "on_chain_timestamp": chain_check["timestamp"],
        "registrar": chain_check["registrar"],
    }
