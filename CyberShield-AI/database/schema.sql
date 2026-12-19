-- CyberShield AI: PostgreSQL 16 Relational Schema
-- Covers all 8 core tables, foreign keys, check constraints, and indexes.

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(24) NOT NULL UNIQUE,
    display_name VARCHAR(64) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    bio TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE posts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(140) NOT NULL,
    content TEXT NOT NULL,
    post_type VARCHAR(16) NOT NULL DEFAULT 'text' CHECK (post_type IN ('text', 'video', 'image')),
    media_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE comments (
    id SERIAL PRIMARY KEY,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE detections (
    id SERIAL PRIMARY KEY,
    comment_id INTEGER NOT NULL UNIQUE REFERENCES comments(id) ON DELETE CASCADE,
    category VARCHAR(32) NOT NULL CHECK (category IN (
        'Non-bullying',
        'Insulting Language',
        'Harassment',
        'Threatening Language',
        'Hate-related Language'
    )),
    confidence NUMERIC(5, 4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    model_version VARCHAR(64) NOT NULL,
    review_status VARCHAR(24) NOT NULL DEFAULT 'not_required' CHECK (review_status IN (
        'not_required',
        'pending_review',
        'approved',
        'rejected'
    )),
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE evidence (
    id SERIAL PRIMARY KEY,
    case_id VARCHAR(32) NOT NULL UNIQUE,
    comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    detection_id INTEGER NOT NULL REFERENCES detections(id) ON DELETE CASCADE,
    public_username VARCHAR(24) NOT NULL,
    comment_snapshot TEXT NOT NULL,
    category VARCHAR(32) NOT NULL,
    confidence NUMERIC(5, 4) NOT NULL,
    evidence_timestamp TIMESTAMPTZ NOT NULL,
    canonical_payload JSONB NOT NULL,
    sha256_hash CHAR(64) NOT NULL,
    tx_hash CHAR(66) NOT NULL,
    block_number BIGINT NOT NULL,
    blockchain_status VARCHAR(24) NOT NULL DEFAULT 'registered',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE complaints (
    id SERIAL PRIMARY KEY,
    case_id VARCHAR(32) NOT NULL UNIQUE REFERENCES evidence(case_id) ON DELETE CASCADE,
    reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    evidence_id INTEGER NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'pending_review' CHECK (status IN (
        'pending_review',
        'approved',
        'rejected'
    )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_reviews (
    id SERIAL PRIMARY KEY,
    case_id VARCHAR(32) NOT NULL REFERENCES evidence(case_id) ON DELETE CASCADE,
    admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    decision VARCHAR(16) NOT NULL CHECK (decision IN ('approved', 'rejected')),
    notes TEXT NOT NULL,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id SERIAL PRIMARY KEY,
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_username VARCHAR(24) NOT NULL,
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(32) NOT NULL,
    target_id VARCHAR(64) NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_posts_user_id ON posts(user_id);
CREATE INDEX idx_comments_post_id ON comments(post_id);
CREATE INDEX idx_detections_category ON detections(category);
CREATE INDEX idx_detections_review_status ON detections(review_status);
CREATE INDEX idx_evidence_case_id ON evidence(case_id);
CREATE INDEX idx_evidence_sha256 ON evidence(sha256_hash);
CREATE INDEX idx_complaints_reporter ON complaints(reporter_user_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- YouTube Data API v3 Ingestion, Evidence & Complaint Tables
CREATE TABLE youtube_scans (
    id SERIAL PRIMARY KEY,
    video_id VARCHAR(16) NOT NULL,
    video_url TEXT NOT NULL,
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    total_fetched INTEGER NOT NULL DEFAULT 0,
    flagged_count INTEGER NOT NULL DEFAULT 0,
    next_page_token TEXT,
    retention_expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE youtube_comments (
    id SERIAL PRIMARY KEY,
    scan_id INTEGER NOT NULL REFERENCES youtube_scans(id) ON DELETE CASCADE,
    youtube_comment_id VARCHAR(64) NOT NULL UNIQUE,
    parent_comment_id VARCHAR(64),
    video_id VARCHAR(16) NOT NULL,
    video_url TEXT NOT NULL,
    author_display_name VARCHAR(128) NOT NULL,
    author_channel_id VARCHAR(64) NOT NULL DEFAULT '',
    author_channel_url TEXT NOT NULL DEFAULT '',
    comment_text TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL,
    collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ai_category VARCHAR(32) NOT NULL CHECK (ai_category IN (
        'Normal',
        'Toxic',
        'Harassment',
        'Cyberbullying',
        'Threatening',
        'Hate Speech',
        'Insulting'
    )),
    confidence NUMERIC(5, 4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    severity VARCHAR(16) NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
    is_harmful BOOLEAN NOT NULL DEFAULT FALSE,
    reason TEXT NOT NULL,
    model_version VARCHAR(64) NOT NULL
);

CREATE TABLE youtube_evidence (
    id SERIAL PRIMARY KEY,
    case_id VARCHAR(32) NOT NULL UNIQUE,
    youtube_comment_row_id INTEGER NOT NULL REFERENCES youtube_comments(id) ON DELETE CASCADE,
    youtube_comment_id VARCHAR(64) NOT NULL UNIQUE,
    video_id VARCHAR(16) NOT NULL,
    video_url TEXT NOT NULL,
    channel_display_name VARCHAR(128) NOT NULL,
    channel_id VARCHAR(64) NOT NULL DEFAULT '',
    comment_text TEXT NOT NULL,
    original_published_at TIMESTAMPTZ NOT NULL,
    collected_at TIMESTAMPTZ NOT NULL,
    ai_category VARCHAR(32) NOT NULL,
    confidence NUMERIC(5, 4) NOT NULL,
    severity VARCHAR(16) NOT NULL,
    reason TEXT NOT NULL,
    canonical_payload JSONB NOT NULL,
    sha256_hash CHAR(64) NOT NULL,
    tx_hash CHAR(66),
    block_number BIGINT,
    chain_mode VARCHAR(24) NOT NULL DEFAULT 'unregistered',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE youtube_complaints (
    id SERIAL PRIMARY KEY,
    complaint_id VARCHAR(32) NOT NULL UNIQUE,
    case_id VARCHAR(32) NOT NULL REFERENCES youtube_evidence(case_id) ON DELETE CASCADE,
    reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    youtube_evidence_id INTEGER NOT NULL REFERENCES youtube_evidence(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'Submitted' CHECK (status IN (
        'Submitted',
        'Under Review',
        'Verified',
        'Resolved',
        'Rejected'
    )),
    reviewer_notes TEXT NOT NULL DEFAULT '',
    tx_hash CHAR(66) NOT NULL,
    block_number BIGINT NOT NULL,
    chain_mode VARCHAR(24) NOT NULL DEFAULT 'ganache-live',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_yt_comments_scan_id ON youtube_comments(scan_id);
CREATE INDEX idx_yt_comments_video_id ON youtube_comments(video_id);
CREATE INDEX idx_yt_evidence_case_id ON youtube_evidence(case_id);
CREATE INDEX idx_yt_complaints_status ON youtube_complaints(status);
