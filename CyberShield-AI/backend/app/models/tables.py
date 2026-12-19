from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from ..database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(24), unique=True, nullable=False, index=True)
    display_name = Column(String(64), nullable=False)
    role = Column(String(16), nullable=False, default="user")
    bio = Column(Text, nullable=False, default="")
    password_hash = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    posts = relationship("Post", back_populates="author", cascade="all, delete-orphan")
    comments = relationship("Comment", back_populates="author", cascade="all, delete-orphan")


class Post(Base):
    __tablename__ = "posts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(140), nullable=False)
    content = Column(Text, nullable=False)
    post_type = Column(String(16), nullable=False, default="text")
    media_path = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    author = relationship("User", back_populates="posts")
    comments = relationship("Comment", back_populates="post", cascade="all, delete-orphan")


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    post = relationship("Post", back_populates="comments")
    author = relationship("User", back_populates="comments")
    detection = relationship("Detection", back_populates="comment", uselist=False, cascade="all, delete-orphan")


class Detection(Base):
    __tablename__ = "detections"

    id = Column(Integer, primary_key=True, index=True)
    comment_id = Column(Integer, ForeignKey("comments.id", ondelete="CASCADE"), unique=True, nullable=False)
    category = Column(String(32), nullable=False, index=True)
    confidence = Column(Numeric(5, 4), nullable=False)
    is_flagged = Column(Boolean, nullable=False, default=False)
    model_version = Column(String(64), nullable=False)
    review_status = Column(String(24), nullable=False, default="not_required", index=True)
    detected_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    comment = relationship("Comment", back_populates="detection")
    evidence = relationship("Evidence", back_populates="detection", uselist=False, cascade="all, delete-orphan")


class Evidence(Base):
    __tablename__ = "evidence"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(32), unique=True, nullable=False, index=True)
    comment_id = Column(Integer, ForeignKey("comments.id", ondelete="CASCADE"), nullable=False)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False)
    detection_id = Column(Integer, ForeignKey("detections.id", ondelete="CASCADE"), nullable=False)
    public_username = Column(String(24), nullable=False)
    comment_snapshot = Column(Text, nullable=False)
    category = Column(String(32), nullable=False)
    confidence = Column(Numeric(5, 4), nullable=False)
    evidence_timestamp = Column(DateTime(timezone=True), nullable=False)
    canonical_payload = Column(JSONB, nullable=False)
    sha256_hash = Column(String(64), nullable=False, index=True)
    tx_hash = Column(String(66), nullable=False)
    block_number = Column(Integer, nullable=False)
    blockchain_status = Column(String(24), nullable=False, default="registered")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    detection = relationship("Detection", back_populates="evidence")


class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(32), ForeignKey("evidence.case_id", ondelete="CASCADE"), unique=True, nullable=False)
    reporter_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    evidence_id = Column(Integer, ForeignKey("evidence.id", ondelete="CASCADE"), nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="pending_review")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class AdminReview(Base):
    __tablename__ = "admin_reviews"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(32), ForeignKey("evidence.case_id", ondelete="CASCADE"), nullable=False)
    admin_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    decision = Column(String(16), nullable=False)
    notes = Column(Text, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_username = Column(String(24), nullable=False)
    action = Column(String(64), nullable=False)
    target_type = Column(String(32), nullable=False)
    target_id = Column(String(64), nullable=False)
    details = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False, index=True)


class YouTubeScan(Base):
    __tablename__ = "youtube_scans"

    id = Column(Integer, primary_key=True, index=True)
    video_id = Column(String(16), nullable=False, index=True)
    video_url = Column(Text, nullable=False)
    requested_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    total_fetched = Column(Integer, nullable=False, default=0)
    flagged_count = Column(Integer, nullable=False, default=0)
    next_page_token = Column(Text, nullable=True)
    retention_expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class YouTubeComment(Base):
    __tablename__ = "youtube_comments"

    id = Column(Integer, primary_key=True, index=True)
    scan_id = Column(Integer, ForeignKey("youtube_scans.id", ondelete="CASCADE"), nullable=False, index=True)
    youtube_comment_id = Column(String(64), unique=True, nullable=False)
    parent_comment_id = Column(String(64), nullable=True)
    video_id = Column(String(16), nullable=False, index=True)
    video_url = Column(Text, nullable=False)
    author_display_name = Column(String(128), nullable=False)
    author_channel_id = Column(String(64), nullable=False, default="")
    author_channel_url = Column(Text, nullable=False, default="")
    comment_text = Column(Text, nullable=False)
    published_at = Column(DateTime(timezone=True), nullable=False)
    collected_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    ai_category = Column(String(32), nullable=False)
    confidence = Column(Numeric(5, 4), nullable=False)
    severity = Column(String(16), nullable=False)
    is_harmful = Column(Boolean, nullable=False, default=False)
    reason = Column(Text, nullable=False)
    model_version = Column(String(64), nullable=False)


class YouTubeEvidence(Base):
    __tablename__ = "youtube_evidence"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(32), unique=True, nullable=False, index=True)
    youtube_comment_row_id = Column(Integer, ForeignKey("youtube_comments.id", ondelete="CASCADE"), nullable=False)
    youtube_comment_id = Column(String(64), unique=True, nullable=False)
    video_id = Column(String(16), nullable=False)
    video_url = Column(Text, nullable=False)
    channel_display_name = Column(String(128), nullable=False)
    channel_id = Column(String(64), nullable=False, default="")
    comment_text = Column(Text, nullable=False)
    original_published_at = Column(DateTime(timezone=True), nullable=False)
    collected_at = Column(DateTime(timezone=True), nullable=False)
    ai_category = Column(String(32), nullable=False)
    confidence = Column(Numeric(5, 4), nullable=False)
    severity = Column(String(16), nullable=False)
    reason = Column(Text, nullable=False)
    canonical_payload = Column(JSONB, nullable=False)
    sha256_hash = Column(String(64), nullable=False, index=True)
    tx_hash = Column(String(66), nullable=True)
    block_number = Column(Integer, nullable=True)
    chain_mode = Column(String(24), nullable=False, default="unregistered")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class YouTubeComplaint(Base):
    __tablename__ = "youtube_complaints"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(String(32), unique=True, nullable=False, index=True)
    case_id = Column(String(32), ForeignKey("youtube_evidence.case_id", ondelete="CASCADE"), nullable=False)
    reporter_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    youtube_evidence_id = Column(Integer, ForeignKey("youtube_evidence.id", ondelete="CASCADE"), nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="Submitted", index=True)
    reviewer_notes = Column(Text, nullable=False, default="")
    tx_hash = Column(String(66), nullable=False)
    block_number = Column(Integer, nullable=False)
    chain_mode = Column(String(24), nullable=False, default="ganache-live")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
