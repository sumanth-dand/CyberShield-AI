import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'cybershield.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      is_simulated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      post_type TEXT NOT NULL DEFAULT 'text' CHECK (post_type IN ('text', 'video', 'image')),
      media_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS detections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL UNIQUE REFERENCES comments(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN (
        'Non-bullying',
        'Insulting Language',
        'Harassment',
        'Threatening Language',
        'Hate-related Language'
      )),
      confidence REAL NOT NULL,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      model_version TEXT NOT NULL,
      inference_mode TEXT NOT NULL DEFAULT 'heuristic-demo',
      review_status TEXT NOT NULL DEFAULT 'not_required' CHECK (review_status IN (
        'not_required',
        'pending_review',
        'approved',
        'rejected'
      )),
      rationale TEXT NOT NULL DEFAULT '',
      detected_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL UNIQUE,
      comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      detection_id INTEGER NOT NULL REFERENCES detections(id) ON DELETE CASCADE,
      public_username TEXT NOT NULL,
      comment_snapshot TEXT NOT NULL,
      category TEXT NOT NULL,
      confidence REAL NOT NULL,
      evidence_timestamp TEXT NOT NULL,
      canonical_payload TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      chain_mode TEXT NOT NULL DEFAULT 'demo-ledger',
      blockchain_status TEXT NOT NULL DEFAULT 'registered',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL UNIQUE REFERENCES evidence(case_id) ON DELETE CASCADE,
      reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      evidence_id INTEGER NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN (
        'pending_review',
        'approved',
        'rejected'
      )),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL REFERENCES evidence(case_id) ON DELETE CASCADE,
      admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
      notes TEXT NOT NULL,
      reviewed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS youtube_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL,
      video_url TEXT NOT NULL,
      requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      total_fetched INTEGER NOT NULL DEFAULT 0,
      flagged_count INTEGER NOT NULL DEFAULT 0,
      pages_fetched INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'completed',
      partial_warning TEXT,
      next_page_token TEXT,
      retention_expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS youtube_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scan_id INTEGER NOT NULL REFERENCES youtube_scans(id) ON DELETE CASCADE,
      youtube_comment_id TEXT NOT NULL UNIQUE,
      parent_comment_id TEXT,
      video_id TEXT NOT NULL,
      video_url TEXT NOT NULL,
      author_display_name TEXT NOT NULL,
      author_channel_id TEXT NOT NULL DEFAULT '',
      author_channel_url TEXT NOT NULL DEFAULT '',
      comment_text TEXT NOT NULL,
      published_at TEXT NOT NULL,
      collected_at TEXT NOT NULL,
      ai_category TEXT NOT NULL CHECK (ai_category IN (
        'Normal',
        'Toxic',
        'Harassment',
        'Cyberbullying',
        'Threatening',
        'Hate Speech',
        'Insulting'
      )),
      confidence REAL NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
      is_harmful INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      model_version TEXT NOT NULL,
      inference_mode TEXT NOT NULL DEFAULT 'heuristic-demo',
      review_status TEXT NOT NULL DEFAULT 'not_required'
    );

    CREATE TABLE IF NOT EXISTS youtube_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL UNIQUE,
      youtube_comment_row_id INTEGER NOT NULL REFERENCES youtube_comments(id) ON DELETE CASCADE,
      youtube_comment_id TEXT NOT NULL UNIQUE,
      video_id TEXT NOT NULL,
      video_url TEXT NOT NULL,
      channel_display_name TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT '',
      comment_text TEXT NOT NULL,
      original_published_at TEXT NOT NULL,
      collected_at TEXT NOT NULL,
      ai_category TEXT NOT NULL,
      confidence REAL NOT NULL,
      severity TEXT NOT NULL,
      reason TEXT NOT NULL,
      canonical_payload TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      tx_hash TEXT,
      block_number INTEGER,
      chain_mode TEXT NOT NULL DEFAULT 'unregistered',
      review_status TEXT NOT NULL DEFAULT 'pending_review',
      admin_decision TEXT,
      admin_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS youtube_complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id TEXT NOT NULL UNIQUE,
      case_id TEXT NOT NULL REFERENCES youtube_evidence(case_id) ON DELETE CASCADE,
      reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      youtube_evidence_id INTEGER NOT NULL REFERENCES youtube_evidence(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN (
        'Submitted',
        'Under Review',
        'Verified',
        'Resolved',
        'Rejected'
      )),
      reviewer_notes TEXT NOT NULL DEFAULT '',
      tx_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      chain_mode TEXT NOT NULL DEFAULT 'demo-ledger',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts(user_id);
    CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id);
    CREATE INDEX IF NOT EXISTS idx_detections_category ON detections(category);
    CREATE INDEX IF NOT EXISTS idx_detections_review_status ON detections(review_status);
    CREATE INDEX IF NOT EXISTS idx_evidence_case_id ON evidence(case_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_reporter ON complaints(reporter_user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_yt_comments_scan_id ON youtube_comments(scan_id);
    CREATE INDEX IF NOT EXISTS idx_yt_comments_video_id ON youtube_comments(video_id);
    CREATE INDEX IF NOT EXISTS idx_yt_evidence_case_id ON youtube_evidence(case_id);
    CREATE INDEX IF NOT EXISTS idx_yt_complaints_status ON youtube_complaints(status);
  `);

  const ensureColumn = (table: string, col: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    }
  };
  ensureColumn('youtube_scans', 'pages_fetched', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('youtube_scans', 'status', "TEXT NOT NULL DEFAULT 'completed'");
  ensureColumn('youtube_scans', 'partial_warning', 'TEXT');
  ensureColumn('youtube_comments', 'review_status', "TEXT NOT NULL DEFAULT 'not_required'");
  ensureColumn('youtube_evidence', 'review_status', "TEXT NOT NULL DEFAULT 'pending_review'");
  ensureColumn('youtube_evidence', 'admin_decision', 'TEXT');
  ensureColumn('youtube_evidence', 'admin_notes', 'TEXT');
  ensureColumn('youtube_evidence', 'reviewed_at', 'TEXT');

  db.exec(`
    UPDATE youtube_comments
    SET review_status = 'pending_review'
    WHERE is_harmful = 1 AND review_status = 'not_required';
  `);

  const userCountRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (userCountRow.count === 0) {
    seedInitialData();
  }
}

export function buildCanonicalEvidence(input: {
  case_id: string;
  comment_id: number;
  post_id: number;
  public_username: string;
  comment_snapshot: string;
  category: string;
  confidence: number;
  evidence_timestamp: string;
}): { canonicalPayload: string; sha256Hash: string } {
  const canonicalObj = {
    case_id: input.case_id,
    category: input.category,
    comment_id: input.comment_id,
    comment_snapshot: input.comment_snapshot,
    confidence: Number(input.confidence.toFixed(4)),
    evidence_timestamp: input.evidence_timestamp,
    post_id: input.post_id,
    public_username: input.public_username,
  };
  const canonicalPayload = JSON.stringify(canonicalObj);
  const sha256Hash = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
  return { canonicalPayload, sha256Hash };
}

export function buildYouTubeCanonicalEvidence(input: {
  case_id: string;
  youtube_comment_id: string;
  video_id: string;
  video_url: string;
  channel_display_name: string;
  channel_id: string;
  comment_text: string;
  original_published_at: string;
  collected_at: string;
  ai_category: string;
  confidence: number;
  severity: string;
}): { canonicalPayload: string; sha256Hash: string } {
  const canonicalObj = {
    ai_category: input.ai_category,
    case_id: input.case_id,
    channel_display_name: input.channel_display_name,
    channel_id: input.channel_id,
    collected_at: input.collected_at,
    comment_text: input.comment_text,
    confidence: Number(input.confidence.toFixed(4)),
    original_published_at: input.original_published_at,
    severity: input.severity,
    video_id: input.video_id,
    video_url: input.video_url,
    youtube_comment_id: input.youtube_comment_id,
  };
  const canonicalPayload = JSON.stringify(canonicalObj);
  const sha256Hash = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
  return { canonicalPayload, sha256Hash };
}

function seedInitialData(): void {
  const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, role, bio, avatar_url, password_hash, is_simulated, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, 1, ?)
  `);

  const u1 = Number(
    insertUser.run(
      'maya_lin',
      'Maya Lin',
      'user',
      'CSE-IoT final year researcher exploring NLP moderation and digital ethics.',
      '/src/assets/images/avatar_researcher_maya_1797011722371.jpg',
      '2026-12-01T09:15:00.000Z'
    ).lastInsertRowid
  );
  const u2 = Number(
    insertUser.run(
      'arjun_rao',
      'Arjun Rao',
      'user',
      'Blockchain architecture lead working on Ganache smart contract evidence registries.',
      '/src/assets/images/avatar_analyst_arjun_1797011723433.jpg',
      '2026-12-02T11:30:00.000Z'
    ).lastInsertRowid
  );
  const u3 = Number(
    insertUser.run(
      'kiran_dev',
      'Kiran Deshmukh',
      'user',
      'Full-stack engineering student documenting campus cybersecurity hackathons.',
      '',
      '2026-12-03T14:20:00.000Z'
    ).lastInsertRowid
  );
  const u4 = Number(
    insertUser.run(
      'priya_nair',
      'Priya Nair',
      'user',
      'Data science undergraduate benchmarking DistilBERT vs TF-IDF text classifiers.',
      '',
      '2026-12-04T16:45:00.000Z'
    ).lastInsertRowid
  );

  const insertPost = db.prepare(`
    INSERT INTO posts (user_id, title, content, post_type, media_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const p1 = Number(
    insertPost.run(
      u1,
      'Campus Digital Ethics Lab — Open Research Demo',
      'Sharing notes from tonight’s lab session on automated cyberbullying triage. Our goal is preserving tamper-evident digital logs for human moderators while preventing false-positive automated bans.',
      'image',
      '/src/assets/images/post_digital_ethics_1797011721919.jpg',
      '2026-12-08T10:15:00.000Z'
    ).lastInsertRowid
  );

  const p2 = Number(
    insertPost.run(
      u2,
      'Cybersecurity Engineering Symposium Key Takeaways',
      'Presented our four-member CSE-IoT prototype on separating private comment content in PostgreSQL from public SHA-256 digests on Ganache. Curious to hear feedback on our EvidenceRegistry.sol gas profile.',
      'image',
      '/src/assets/images/post_campus_hackathon_1797011723239.jpg',
      '2026-12-09T13:40:00.000Z'
    ).lastInsertRowid
  );

  const p3 = Number(
    insertPost.run(
      u4,
      'Evaluating Macro F1 on Multi-Class Toxicity Benchmarks',
      'DistilBERT captures implicit harassment much better than unigram TF-IDF + Logistic Regression, especially on indirect sarcasm. Still, every flagged item must route to human review before any complaint PDF is exported.',
      'text',
      null,
      '2026-12-10T08:50:00.000Z'
    ).lastInsertRowid
  );

  const insertComment = db.prepare(`
    INSERT INTO comments (post_id, user_id, content, created_at)
    VALUES (?, ?, ?, ?)
  `);

  const insertDetection = db.prepare(`
    INSERT INTO detections (comment_id, category, confidence, is_flagged, model_version, inference_mode, review_status, rationale, detected_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvidence = db.prepare(`
    INSERT INTO evidence (
      case_id, comment_id, post_id, detection_id, public_username,
      comment_snapshot, category, confidence, evidence_timestamp,
      canonical_payload, sha256_hash, tx_hash, block_number,
      chain_mode, blockchain_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo-ledger', 'registered', ?)
  `);

  // Comment 1: Non-bullying
  const c1 = Number(
    insertComment.run(
      p1,
      u2,
      'Great writeup Maya! Keeping PII off-chain while anchoring SHA-256 hashes is the cleanest approach for GDPR and academic compliance.',
      '2026-12-08T11:05:00.000Z'
    ).lastInsertRowid
  );
  insertDetection.run(
    c1,
    'Non-bullying',
    0.9642,
    0,
    'cybershield-demo-v1.0',
    'heuristic-demo',
    'not_required',
    'Constructive academic feedback with zero hostile markers.',
    '2026-12-08T11:05:01.000Z'
  );

  // Comment 2: Harassment (Approved sample case)
  const c2Ts = '2026-12-09T15:12:00.000Z';
  const c2Text = 'Stop posting your pathetic project updates here, nobody wants you in this department and we will make sure everyone laughs at your presentation.';
  const c2 = Number(insertComment.run(p1, u3, c2Text, c2Ts).lastInsertRowid);
  const d2 = Number(
    insertDetection.run(
      c2,
      'Harassment',
      0.9125,
      1,
      'cybershield-demo-v1.0',
      'heuristic-demo',
      'approved',
      'Detected targeted exclusion and sustained personal humiliation intent.',
      c2Ts
    ).lastInsertRowid
  );
  const case1Id = 'CS-2026-1001';
  const canon1 = buildCanonicalEvidence({
    case_id: case1Id,
    comment_id: c2,
    post_id: p1,
    public_username: 'kiran_dev',
    comment_snapshot: c2Text,
    category: 'Harassment',
    confidence: 0.9125,
    evidence_timestamp: c2Ts,
  });
  const tx1 = '0x' + crypto.createHash('sha256').update(`tx:${canon1.sha256Hash}`).digest('hex');
  const e1 = Number(
    insertEvidence.run(
      case1Id,
      c2,
      p1,
      d2,
      'kiran_dev',
      c2Text,
      'Harassment',
      0.9125,
      c2Ts,
      canon1.canonicalPayload,
      canon1.sha256Hash,
      tx1,
      104,
      c2Ts
    ).lastInsertRowid
  );

  // Comment 3: Threatening Language (Pending review sample case)
  const c3Ts = '2026-12-10T10:20:00.000Z';
  const c3Text = 'If you show up at the lab tomorrow I am going to wreck your workstation and wait outside until you regret speaking up.';
  const c3 = Number(insertComment.run(p2, u3, c3Text, c3Ts).lastInsertRowid);
  const d3 = Number(
    insertDetection.run(
      c3,
      'Threatening Language',
      0.948,
      1,
      'cybershield-demo-v1.0',
      'heuristic-demo',
      'pending_review',
      'Detected explicit physical intimidation and conditional threat markers.',
      c3Ts
    ).lastInsertRowid
  );
  const case2Id = 'CS-2026-1002';
  const canon2 = buildCanonicalEvidence({
    case_id: case2Id,
    comment_id: c3,
    post_id: p2,
    public_username: 'kiran_dev',
    comment_snapshot: c3Text,
    category: 'Threatening Language',
    confidence: 0.948,
    evidence_timestamp: c3Ts,
  });
  const tx2 = '0x' + crypto.createHash('sha256').update(`tx:${canon2.sha256Hash}`).digest('hex');
  const e2 = Number(
    insertEvidence.run(
      case2Id,
      c3,
      p2,
      d3,
      'kiran_dev',
      c3Text,
      'Threatening Language',
      0.948,
      c3Ts,
      canon2.canonicalPayload,
      canon2.sha256Hash,
      tx2,
      105,
      c3Ts
    ).lastInsertRowid
  );

  // Comment 4: Insulting Language (Rejected false-positive sample)
  const c4Ts = '2026-12-10T14:05:00.000Z';
  const c4Text = 'That TF-IDF baseline script is kind of sloppy and silly compared to your transformer notebook, fix the tokenizer split.';
  const c4 = Number(insertComment.run(p3, u2, c4Text, c4Ts).lastInsertRowid);
  const d4 = Number(
    insertDetection.run(
      c4,
      'Insulting Language',
      0.671,
      1,
      'cybershield-demo-v1.0',
      'heuristic-demo',
      'rejected',
      'Detected mild disparaging adjectives directed at code quality rather than a person.',
      c4Ts
    ).lastInsertRowid
  );
  const case3Id = 'CS-2026-1003';
  const canon3 = buildCanonicalEvidence({
    case_id: case3Id,
    comment_id: c4,
    post_id: p3,
    public_username: 'arjun_rao',
    comment_snapshot: c4Text,
    category: 'Insulting Language',
    confidence: 0.671,
    evidence_timestamp: c4Ts,
  });
  const tx3 = '0x' + crypto.createHash('sha256').update(`tx:${canon3.sha256Hash}`).digest('hex');
  const e3 = Number(
    insertEvidence.run(
      case3Id,
      c4,
      p3,
      d4,
      'arjun_rao',
      c4Text,
      'Insulting Language',
      0.671,
      c4Ts,
      canon3.canonicalPayload,
      canon3.sha256Hash,
      tx3,
      106,
      c4Ts
    ).lastInsertRowid
  );

  // Comment 5: Non-bullying
  const c5 = Number(
    insertComment.run(
      p3,
      u1,
      'Thanks for running the false-positive audit Priya. Adding precision-recall curves per class will make our evaluation chapter much stronger.',
      '2026-12-10T16:10:00.000Z'
    ).lastInsertRowid
  );
  insertDetection.run(
    c5,
    'Non-bullying',
    0.981,
    0,
    'cybershield-demo-v1.0',
    'heuristic-demo',
    'not_required',
    'Neutral collaborative research comment.',
    '2026-12-10T16:10:01.000Z'
  );

  // Complaints corresponding to sample cases
  const insertComplaint = db.prepare(`
    INSERT INTO complaints (case_id, reporter_user_id, evidence_id, reason, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertComplaint.run(
    case1Id,
    u1,
    e1,
    'Targeted harassment and intimidation directed at my academic presentation.',
    'approved',
    c2Ts,
    '2026-12-09T16:00:00.000Z'
  );
  insertComplaint.run(
    case2Id,
    u2,
    e2,
    'Explicit threat of physical property damage and personal confrontation outside the lab.',
    'pending_review',
    c3Ts,
    c3Ts
  );
  insertComplaint.run(
    case3Id,
    u4,
    e3,
    'Automated flag on code critique; submitted for moderator false-positive verification.',
    'rejected',
    c4Ts,
    '2026-12-10T15:30:00.000Z'
  );

  // Admin reviews + Audit log entries (using simulated system audit actor)
  db.prepare(`
    INSERT INTO admin_reviews (case_id, admin_user_id, decision, notes, reviewed_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    case1Id,
    u1,
    'approved',
    'Verified targeted harassment pattern and intact SHA-256 digest. Approved for affected user PDF evidence export.',
    '2026-12-09T16:00:00.000Z'
  );

  db.prepare(`
    INSERT INTO admin_reviews (case_id, admin_user_id, decision, notes, reviewed_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    case3Id,
    u1,
    'rejected',
    'False positive: critique targets software script quality rather than an individual. Marked rejected; no user sanction applied.',
    '2026-12-10T15:30:00.000Z'
  );

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (actor_user_id, actor_username, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run(
    null,
    'soc_reviewer_seed',
    'CASE_APPROVED',
    'evidence',
    case1Id,
    'Approved case CS-2026-1001 after verifying SHA-256 evidence digest.',
    '2026-12-09T16:00:00.000Z'
  );
  insertAudit.run(
    null,
    'soc_reviewer_seed',
    'CASE_REJECTED',
    'evidence',
    case3Id,
    'Rejected case CS-2026-1003 as benign technical critique (false positive).',
    '2026-12-10T15:30:00.000Z'
  );
}
