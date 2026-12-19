from datetime import datetime
from typing import Optional, Literal
from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=24, pattern=r"^[a-zA-Z0-9_]+$")
    display_name: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=6, max_length=128)
    bio: str = Field(default="", max_length=250)


class LoginRequest(BaseModel):
    username: str
    password: str


class CommentCreateRequest(BaseModel):
    post_id: int = Field(..., gt=0)
    content: str = Field(..., min_length=2, max_length=1500)


class AnalyzeTextRequest(BaseModel):
    text: str = Field(..., min_length=2, max_length=1500)


class ComplaintCreateRequest(BaseModel):
    comment_id: int = Field(..., gt=0)
    reason: str = Field(..., min_length=8, max_length=500)


class AdminReviewRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    notes: str = Field(..., min_length=4, max_length=1000)


class DetectionOut(BaseModel):
    category: str
    confidence: float
    is_flagged: bool
    model_version: str
    review_status: str
    detected_at: datetime
    disclaimer: Optional[str] = None
