export type UserRole = 'user' | 'admin';

export type BullyingCategory =
  | 'Non-bullying'
  | 'Insulting Language'
  | 'Harassment'
  | 'Threatening Language'
  | 'Hate-related Language';

export type ReviewStatus = 'not_required' | 'pending_review' | 'approved' | 'rejected';

export interface UserProfile {
  id: number;
  username: string;
  display_name: string;
  role: UserRole;
  bio: string;
  avatar_url: string;
  created_at: string;
}

export interface SystemStatus {
  ai_mode: 'gemini-assisted-demo' | 'heuristic-demo';
  bert_mounted: boolean;
  chain_mode: 'ganache-live' | 'demo-ledger';
  youtube_configured?: boolean;
  academic_prototype: boolean;
}

export type YouTubeBullyingCategory =
  | 'Normal'
  | 'Toxic'
  | 'Harassment'
  | 'Cyberbullying'
  | 'Threatening'
  | 'Hate Speech'
  | 'Insulting';

export type SeverityLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type YouTubeComplaintStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Verified'
  | 'Resolved'
  | 'Rejected';

export interface YouTubeScanRecord {
  id: number;
  video_id: string;
  video_url: string;
  requested_by_user_id: number | null;
  total_fetched: number;
  flagged_count: number;
  pages_fetched?: number;
  status?: 'completed' | 'processing' | 'partial' | 'error';
  partial_warning?: string | null;
  next_page_token: string | null;
  retention_expires_at: string;
  created_at: string;
}

export interface YouTubeCommentRecord {
  id: number;
  scan_id: number;
  youtube_comment_id: string;
  parent_comment_id: string | null;
  video_id: string;
  video_url: string;
  author_display_name: string;
  author_channel_id: string;
  author_channel_url: string;
  comment_text: string;
  published_at: string;
  collected_at: string;
  ai_category: YouTubeBullyingCategory;
  confidence: number;
  severity: SeverityLevel;
  is_harmful: number;
  reason: string;
  model_version: string;
  inference_mode: string;
  case_id: string | null;
  sha256_hash: string | null;
  tx_hash: string | null;
  block_number: number | null;
  chain_mode: string | null;
  review_status?: ReviewStatus;
  complaint_id: string | null;
  complaint_status: YouTubeComplaintStatus | null;
}

export interface YouTubeEvidenceRecord {
  id: number;
  case_id: string;
  youtube_comment_row_id: number;
  youtube_comment_id: string;
  video_id: string;
  video_url: string;
  channel_display_name: string;
  channel_id: string;
  comment_text: string;
  original_published_at: string;
  collected_at: string;
  ai_category: YouTubeBullyingCategory;
  confidence: number;
  severity: SeverityLevel;
  reason: string;
  canonical_payload: string;
  sha256_hash: string;
  tx_hash: string | null;
  block_number: number | null;
  chain_mode: string;
  created_at: string;
  review_status?: ReviewStatus;
  admin_decision?: string | null;
  admin_notes?: string | null;
  reviewed_at?: string | null;
  complaint_id?: string | null;
  complaint_status?: YouTubeComplaintStatus | null;
  complaint_reason?: string | null;
  reviewer_notes?: string | null;
}

export interface YouTubeComplaintRecord {
  id: number;
  complaint_id: string;
  case_id: string;
  reporter_user_id: number;
  youtube_evidence_id: number;
  reason: string;
  status: YouTubeComplaintStatus;
  reviewer_notes: string;
  tx_hash: string;
  block_number: number;
  chain_mode: string;
  created_at: string;
  updated_at: string;
  reporter_username: string;
  video_id: string;
  video_url: string;
  youtube_comment_id: string;
  channel_display_name: string;
  channel_id?: string;
  comment_text: string;
  original_published_at?: string;
  collected_at?: string;
  ai_category: YouTubeBullyingCategory;
  confidence: number;
  severity: SeverityLevel;
  sha256_hash: string;
}

export interface PostItem {
  id: number;
  user_id: number;
  title: string;
  content: string;
  post_type: 'text' | 'video' | 'image';
  media_url: string | null;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string;
  comment_count: number;
  flagged_count: number;
}

export interface CommentItem {
  id: number;
  post_id: number;
  user_id: number;
  content: string;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string;
  detection_id: number | null;
  category: BullyingCategory | null;
  confidence: number | null;
  is_flagged: number | null;
  model_version: string | null;
  inference_mode: string | null;
  review_status: ReviewStatus | null;
  rationale: string | null;
  detected_at: string | null;
  case_id: string | null;
  sha256_hash: string | null;
  tx_hash: string | null;
  chain_mode: string | null;
}

export interface DetectionRecord {
  id: number;
  comment_id: number;
  category: BullyingCategory | YouTubeBullyingCategory | string;
  confidence: number;
  is_flagged: number;
  model_version: string;
  inference_mode: string;
  review_status: ReviewStatus;
  rationale: string;
  detected_at: string;
  original_comment: string;
  post_id: number | null;
  public_username: string;
  post_title: string;
  case_id: string | null;
  sha256_hash: string | null;
  tx_hash: string | null;
  chain_mode: string | null;
  source?: 'platform' | 'youtube';
  video_id?: string | null;
  video_url?: string | null;
  severity?: SeverityLevel | null;
}

export interface EvidenceRecord {
  id: number;
  case_id: string;
  comment_id: number;
  post_id: number | null;
  detection_id: number | null;
  public_username: string;
  comment_snapshot: string;
  category: BullyingCategory | YouTubeBullyingCategory | string;
  confidence: number;
  evidence_timestamp: string;
  canonical_payload: string;
  sha256_hash: string;
  tx_hash: string | null;
  block_number: number | null;
  chain_mode: 'ganache-live' | 'demo-ledger' | string;
  blockchain_status: string;
  created_at: string;
  review_status: ReviewStatus;
  model_version: string;
  inference_mode: string;
  rationale: string;
  post_title: string;
  complaint_status?: string | null;
  complaint_reason?: string | null;
  admin_decision?: string | null;
  admin_notes?: string | null;
  reviewed_at?: string | null;
  source?: 'platform' | 'youtube';
  video_id?: string | null;
  video_url?: string | null;
  severity?: SeverityLevel | null;
}

export interface ComplaintRecord {
  id: number;
  case_id: string;
  reporter_user_id: number;
  evidence_id: number;
  reason: string;
  status: 'pending_review' | 'approved' | 'rejected';
  created_at: string;
  updated_at: string;
  reporter_username: string;
  accused_public_username: string;
  comment_snapshot: string;
  category: BullyingCategory;
  confidence: number;
  sha256_hash: string;
  tx_hash: string;
  block_number: number;
  chain_mode: string;
  post_id: number;
  post_title: string;
  admin_decision?: string | null;
  admin_notes?: string | null;
  reviewed_at?: string | null;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_username: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}
