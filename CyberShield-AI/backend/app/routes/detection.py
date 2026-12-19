from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import Detection
from ..schemas.dto import AnalyzeTextRequest
from ..services.bert_service import classify_text

router = APIRouter()


@router.post("/analyze")
def analyze_text(payload: AnalyzeTextRequest):
    category, confidence, is_flagged, model_version = classify_text(payload.text)
    return {
        "category": category,
        "confidence": confidence,
        "is_flagged": is_flagged,
        "model_version": model_version,
        "detected_at": datetime.now(timezone.utc).isoformat(),
        "disclaimer": "AI indicator requiring human review, not legal proof.",
    }


@router.get("/results")
def list_detection_results(db: Session = Depends(get_db)):
    return db.query(Detection).order_by(Detection.detected_at.desc()).all()
