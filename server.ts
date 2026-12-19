import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';

import { initDatabase, db, buildCanonicalEvidence, buildYouTubeCanonicalEvidence } from './server/db.ts';
import { analyzeCommentText, analyzeYouTubeCommentsBatch } from './server/aiClassifier.ts';
import {
  isGanacheConfigured,
  registerEvidenceOnChain,
  verifyEvidenceOnChain,
} from './server/blockchain.ts';
import { generateEvidencePdfBuffer, generateYouTubeEvidencePdfBuffer } from './server/pdfGenerator.ts';
import {
  YouTubeApiError,
  extractYouTubeVideoId,
  fetchYouTubeCommentThreads,
  isYouTubeConfigured,
  testYouTubeConnection,
  type YouTubeFetchedComment,
} from './server/youtubeService.ts';

dotenv.config();
initDatabase();

const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface JwtPayload {
  userId: number;
  username: string;
  role: 'user' | 'admin';
}

interface AuthRequest extends Request {
  auth?: JwtPayload;
}

function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
}

function verifyTokenOptional(req: AuthRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.auth = jwt.verify(token, JWT_SECRET) as JwtPayload;
      } catch {
        // Invalid/expired token treated as unauthenticated on optional routes
      }
    }
  }
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    req.auth = jwt.verify(token, JWT_SECRET) as JwtPayload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'SOC Administrator privileges required for this action.' });
      return;
    }
    next();
  });
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function nextSequentialCode(
  table: 'evidence' | 'youtube_evidence' | 'youtube_complaints',
  col: 'case_id' | 'complaint_id',
  prefix: string,
  base: number
): string {
  const idRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS max_id FROM ${table}`).get() as { max_id: number };
  const suffixRow = db
    .prepare(`SELECT COALESCE(MAX(CAST(substr(${col}, ?) AS INTEGER)), 0) AS max_num FROM ${table}`)
    .get(prefix.length + 1) as { max_num: number };
  const nextSeq = Math.max(base + Number(idRow.max_id), Number(suffixRow.max_num) + 1);
  return `${prefix}${nextSeq}`;
}

function nextCaseId(): string {
  return nextSequentialCode('evidence', 'case_id', 'CS-2026-', 1001);
}

function nextYouTubeCaseId(): string {
  return nextSequentialCode('youtube_evidence', 'case_id', 'YT-2026-', 1001);
}

function nextYouTubeComplaintId(): string {
  return nextSequentialCode('youtube_complaints', 'complaint_id', 'CMP-YT-', 2001);
}

const cancelledScanIds = new Set<number>();

async function backfillUnregisteredYouTubeEvidence(): Promise<void> {
  const unregistered = db
    .prepare(
      'SELECT id, case_id, sha256_hash FROM youtube_evidence WHERE tx_hash IS NULL OR block_number IS NULL ORDER BY id ASC'
    )
    .all() as Array<{ id: number; case_id: string; sha256_hash: string }>;

  for (const row of unregistered) {
    const receipt = await registerEvidenceOnChain(row.case_id, row.sha256_hash);
    db.prepare('UPDATE youtube_evidence SET tx_hash = ?, block_number = ?, chain_mode = ? WHERE id = ?').run(
      receipt.tx_hash,
      receipt.block_number,
      receipt.chain_mode,
      row.id
    );
  }
  if (unregistered.length > 0) {
    console.log(`Backfilled blockchain anchor for ${unregistered.length} YouTube evidence record(s).`);
  }
}

async function persistYouTubeCommentsPage(
  scanId: number,
  ytComments: YouTubeFetchedComment[],
  authUser?: JwtPayload
): Promise<{ flaggedInPage: number }> {
  if (ytComments.length === 0) {
    return { flaggedInPage: 0 };
  }

  const unseenComments: YouTubeFetchedComment[] = [];
  const checkExistingInScan = db.prepare(
    'SELECT id FROM youtube_comments WHERE youtube_comment_id = ? AND scan_id = ?'
  );
  for (const item of ytComments) {
    if (!checkExistingInScan.get(item.youtube_comment_id, scanId)) {
      unseenComments.push(item);
    }
  }

  if (unseenComments.length === 0) {
    return { flaggedInPage: 0 };
  }

  const now = new Date().toISOString();
  let flaggedInPage = 0;
  const classifications = await analyzeYouTubeCommentsBatch(unseenComments.map((item) => item.comment_text));

  for (let i = 0; i < unseenComments.length; i += 1) {
    if (cancelledScanIds.has(scanId)) {
      break;
    }
    const scanStillExists = db.prepare('SELECT id FROM youtube_scans WHERE id = ?').get(scanId);
    if (!scanStillExists) {
      break;
    }

    const item = unseenComments[i];
    const cls = classifications[i];
    if (cls.is_harmful) flaggedInPage += 1;

    const reviewStatus = cls.is_harmful ? 'pending_review' : 'not_required';

    const existingComment = db
      .prepare('SELECT id, collected_at, review_status FROM youtube_comments WHERE youtube_comment_id = ?')
      .get(item.youtube_comment_id) as
      | { id: number; collected_at: string; review_status: string }
      | undefined;

    let commentRowId: number;
    let effectiveCollectedAt = now;

    if (existingComment) {
      commentRowId = existingComment.id;
      effectiveCollectedAt = existingComment.collected_at;
      const preservedStatus =
        existingComment.review_status === 'approved' || existingComment.review_status === 'rejected'
          ? existingComment.review_status
          : reviewStatus;
      db.prepare(
        `UPDATE youtube_comments
         SET scan_id = ?, ai_category = ?, confidence = ?, severity = ?, is_harmful = ?,
             reason = ?, model_version = ?, inference_mode = ?, review_status = ?
         WHERE id = ?`
      ).run(
        scanId,
        cls.category,
        cls.confidence,
        cls.severity,
        cls.is_harmful ? 1 : 0,
        cls.reason,
        cls.model_version,
        cls.inference_mode,
        preservedStatus,
        commentRowId
      );
    } else {
      const insertRes = db
        .prepare(
          `INSERT INTO youtube_comments (
             scan_id, youtube_comment_id, parent_comment_id, video_id, video_url,
             author_display_name, author_channel_id, author_channel_url,
             comment_text, published_at, collected_at, ai_category, confidence,
             severity, is_harmful, reason, model_version, inference_mode, review_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          scanId,
          item.youtube_comment_id,
          item.parent_comment_id,
          item.video_id,
          item.video_url,
          item.author_display_name,
          item.author_channel_id,
          item.author_channel_url,
          item.comment_text,
          item.published_at,
          now,
          cls.category,
          cls.confidence,
          cls.severity,
          cls.is_harmful ? 1 : 0,
          cls.reason,
          cls.model_version,
          cls.inference_mode,
          reviewStatus
        );
      commentRowId = Number(insertRes.lastInsertRowid);
    }

    if (cls.is_harmful) {
      const existingEv = db
        .prepare('SELECT id, case_id, sha256_hash, tx_hash FROM youtube_evidence WHERE youtube_comment_id = ?')
        .get(item.youtube_comment_id) as
        | { id: number; case_id: string; sha256_hash: string; tx_hash: string | null }
        | undefined;

      if (!existingEv) {
        const caseId = nextYouTubeCaseId();
        const canonical = buildYouTubeCanonicalEvidence({
          case_id: caseId,
          youtube_comment_id: item.youtube_comment_id,
          video_id: item.video_id,
          video_url: item.video_url,
          channel_display_name: item.author_display_name,
          channel_id: item.author_channel_id,
          comment_text: item.comment_text,
          original_published_at: item.published_at,
          collected_at: effectiveCollectedAt,
          ai_category: cls.category,
          confidence: cls.confidence,
          severity: cls.severity,
        });

        const chainReceipt = await registerEvidenceOnChain(caseId, canonical.sha256Hash);

        db.prepare(
          `INSERT INTO youtube_evidence (
             case_id, youtube_comment_row_id, youtube_comment_id, video_id, video_url,
             channel_display_name, channel_id, comment_text, original_published_at,
             collected_at, ai_category, confidence, severity, reason,
             canonical_payload, sha256_hash, tx_hash, block_number, chain_mode, review_status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)`
        ).run(
          caseId,
          commentRowId,
          item.youtube_comment_id,
          item.video_id,
          item.video_url,
          item.author_display_name,
          item.author_channel_id,
          item.comment_text,
          item.published_at,
          effectiveCollectedAt,
          cls.category,
          cls.confidence,
          cls.severity,
          cls.reason,
          canonical.canonicalPayload,
          canonical.sha256Hash,
          chainReceipt.tx_hash,
          chainReceipt.block_number,
          chainReceipt.chain_mode,
          now
        );

        appendAuditLog(
          authUser?.userId ?? null,
          authUser?.username ?? 'soc_analyst',
          'AUTO_EVIDENCE_CREATED',
          'youtube_evidence',
          caseId,
          `YouTube comment ${item.youtube_comment_id} flagged as ${cls.category} (${(cls.confidence * 100).toFixed(1)}%). SHA-256 registered via ${chainReceipt.chain_mode}.`
        );
      } else if (!existingEv.tx_hash) {
        const chainReceipt = await registerEvidenceOnChain(existingEv.case_id, existingEv.sha256_hash);
        db.prepare(
          `UPDATE youtube_evidence SET tx_hash = ?, block_number = ?, chain_mode = ? WHERE id = ?`
        ).run(chainReceipt.tx_hash, chainReceipt.block_number, chainReceipt.chain_mode, existingEv.id);
      }
    }
  }

  return { flaggedInPage };
}

function getScanCounts(scanId: number): { total: number; flagged: number } {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN is_harmful = 1 THEN 1 ELSE 0 END), 0) AS flagged
       FROM youtube_comments WHERE scan_id = ?`
    )
    .get(scanId) as { total: number; flagged: number };
  return { total: Number(row.total || 0), flagged: Number(row.flagged || 0) };
}

async function continueYouTubeScanInBackground(
  scanId: number,
  videoId: string,
  initialNextPageToken?: string,
  authUser?: JwtPayload
): Promise<void> {
  let currentToken: string | undefined = initialNextPageToken;
  let pagesFetched = initialNextPageToken ? 1 : 0;
  let finalStatus: 'completed' | 'partial' = 'completed';
  let partialWarning: string | null = null;
  let shouldContinue = true;

  try {
    while (shouldContinue) {
      if (cancelledScanIds.has(scanId)) {
        return;
      }
      const scanStillExists = db.prepare('SELECT id FROM youtube_scans WHERE id = ?').get(scanId);
      if (!scanStillExists) {
        return;
      }

      const page = await fetchYouTubeCommentThreads(videoId, currentToken, 100, true);
      if (cancelledScanIds.has(scanId)) {
        return;
      }

      pagesFetched += 1;
      await persistYouTubeCommentsPage(scanId, page.comments, authUser);

      if (cancelledScanIds.has(scanId) || !db.prepare('SELECT id FROM youtube_scans WHERE id = ?').get(scanId)) {
        return;
      }

      const counts = getScanCounts(scanId);
      if (page.partial_warning) {
        finalStatus = 'partial';
        partialWarning = page.partial_warning;
        db.prepare(
          `UPDATE youtube_scans
           SET total_fetched = ?, flagged_count = ?, pages_fetched = ?, next_page_token = NULL, status = 'partial', partial_warning = ?
           WHERE id = ?`
        ).run(counts.total, counts.flagged, pagesFetched, partialWarning, scanId);
        break;
      }

      currentToken = page.next_page_token || undefined;
      shouldContinue = Boolean(currentToken);
      db.prepare(
        `UPDATE youtube_scans
         SET total_fetched = ?, flagged_count = ?, pages_fetched = ?, next_page_token = ?, status = ?
         WHERE id = ?`
      ).run(
        counts.total,
        counts.flagged,
        pagesFetched,
        currentToken ?? null,
        shouldContinue ? 'processing' : 'completed',
        scanId
      );
    }
  } catch (err) {
    if (cancelledScanIds.has(scanId) || !db.prepare('SELECT id FROM youtube_scans WHERE id = ?').get(scanId)) {
      return;
    }
    const counts = getScanCounts(scanId);
    finalStatus = 'partial';
    partialWarning =
      err instanceof Error
        ? `${err.message} Saved ${counts.total} comment(s) retrieved across ${pagesFetched} page(s).`
        : `Background scan interrupted after ${pagesFetched} page(s).`;
    db.prepare(
      `UPDATE youtube_scans
       SET total_fetched = ?, flagged_count = ?, pages_fetched = ?, next_page_token = NULL, status = 'partial', partial_warning = ?
       WHERE id = ?`
    ).run(counts.total, counts.flagged, pagesFetched, partialWarning, scanId);
  } finally {
    if (!cancelledScanIds.has(scanId) && db.prepare('SELECT id FROM youtube_scans WHERE id = ?').get(scanId)) {
      const counts = getScanCounts(scanId);
      appendAuditLog(
        authUser?.userId ?? null,
        authUser?.username ?? 'soc_analyst',
        'YOUTUBE_SCAN_COMPLETED',
        'youtube_scan',
        videoId,
        `Full pagination scan #${scanId} (${videoId}) ${finalStatus}: ${counts.total} comment(s) across ${pagesFetched} page(s), ${counts.flagged} flagged.`
      );
    }
    cancelledScanIds.delete(scanId);
  }
}

function appendAuditLog(
  actorUserId: number | null,
  actorUsername: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, actor_username, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(actorUserId, actorUsername, action, targetType, targetId, details, new Date().toISOString());
}

// Secure Multer storage for video/image uploads
const ALLOWED_MIME_TO_EXT: Record<string, { ext: string; postType: 'video' | 'image' }> = {
  'video/mp4': { ext: '.mp4', postType: 'video' },
  'video/webm': { ext: '.webm', postType: 'video' },
  'video/quicktime': { ext: '.mov', postType: 'video' },
  'image/jpeg': { ext: '.jpg', postType: 'image' },
  'image/png': { ext: '.png', postType: 'image' },
  'image/webp': { ext: '.webp', postType: 'image' },
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const mapping = ALLOWED_MIME_TO_EXT[file.mimetype];
      const ext = mapping ? mapping.ext : '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB cap
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed formats: MP4, WebM, MOV, JPG, PNG, WebP.'));
    }
  },
});

async function startServer() {
  await backfillUnregisteredYouTubeEvidence();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  });

  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again shortly.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);

  // Serve uploaded media safely with strict path-traversal boundary check
  app.get('/uploads/:filename', (req, res) => {
    const rawName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(mp4|webm|mov|jpg|png|webp)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // ---------------------------------------------------------------------------
  // System Status Endpoint (public capability flags only — no secrets)
  // ---------------------------------------------------------------------------
  app.get('/api/system/status', (_req, res) => {
    const hasGemini = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
        process.env.GEMINI_API_KEY.trim() !== ''
    );
    res.json({
      ai_mode: hasGemini ? 'gemini-assisted-demo' : 'heuristic-demo',
      bert_mounted: false,
      chain_mode: isGanacheConfigured() ? 'ganache-live' : 'demo-ledger',
      youtube_configured: isYouTubeConfigured(),
      academic_prototype: true,
    });
  });

  // ---------------------------------------------------------------------------
  // Authentication Routes
  // ---------------------------------------------------------------------------
  app.get('/api/auth/simulated-users', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, username, display_name, bio, avatar_url, created_at
         FROM users WHERE is_simulated = 1 AND role = 'user' ORDER BY id ASC`
      )
      .all();
    res.json({ users: rows });
  });

  app.post('/api/auth/register', async (req, res) => {
    const username = sanitizeText(req.body?.username, 24).toLowerCase();
    const displayName = sanitizeText(req.body?.display_name, 48);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const bio = sanitizeText(req.body?.bio, 200);

    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      res.status(400).json({
        error: 'Username must be 3-24 characters using lowercase letters, numbers, or underscores.',
      });
      return;
    }
    if (username === 'admin' || username === 'soc_admin') {
      res.status(400).json({ error: 'Reserved username. Please choose a public platform handle.' });
      return;
    }
    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'Display name must be at least 2 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      res.status(409).json({ error: 'That platform username is already registered.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = db
      .prepare(
        `INSERT INTO users (username, display_name, role, bio, avatar_url, password_hash, is_simulated, created_at)
         VALUES (?, ?, 'user', ?, '', ?, 0, ?)`
      )
      .run(username, displayName, bio, passwordHash, new Date().toISOString());

    const userId = Number(result.lastInsertRowid);
    const user = db
      .prepare('SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE id = ?')
      .get(userId) as {
      id: number;
      username: string;
      display_name: string;
      role: 'user' | 'admin';
      bio: string;
      avatar_url: string;
      created_at: string;
    };

    appendAuditLog(userId, user.username, 'USER_REGISTERED', 'user', String(userId), 'New simulated platform account registered.');
    const token = signToken({ userId: user.id, username: user.username, role: user.role });
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const username = sanitizeText(req.body?.username, 24).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const user = db
      .prepare(
        'SELECT id, username, display_name, role, bio, avatar_url, password_hash, is_simulated, created_at FROM users WHERE username = ?'
      )
      .get(username) as
      | {
          id: number;
          username: string;
          display_name: string;
          role: 'user' | 'admin';
          bio: string;
          avatar_url: string;
          password_hash: string | null;
          is_simulated: number;
          created_at: string;
        }
      | undefined;

    if (!user || !user.password_hash) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signToken({ userId: user.id, username: user.username, role: user.role });
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        bio: user.bio,
        avatar_url: user.avatar_url,
        created_at: user.created_at,
      },
    });
  });

  // Simulated user switcher (strictly non-admin pre-seeded academic personas)
  app.post('/api/auth/simulated-login', (req, res) => {
    const username = sanitizeText(req.body?.username, 24).toLowerCase();
    const user = db
      .prepare(
        `SELECT id, username, display_name, role, bio, avatar_url, created_at
         FROM users WHERE username = ? AND is_simulated = 1 AND role = 'user'`
      )
      .get(username) as
      | {
          id: number;
          username: string;
          display_name: string;
          role: 'user';
          bio: string;
          avatar_url: string;
          created_at: string;
        }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Simulated persona not found.' });
      return;
    }

    const token = signToken({ userId: user.id, username: user.username, role: 'user' });
    res.json({ token, user });
  });

  app.get('/api/auth/admin-status', (_req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    const row = db
      .prepare("SELECT value FROM system_config WHERE key = 'admin_passcode_hash'")
      .get() as { value: string } | undefined;
    res.json({
      configured: Boolean(row?.value),
      source: row?.value ? 'claimed' : 'unclaimed',
    });
  });

  app.post('/api/auth/admin-claim', async (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({ error: 'Admin passcode is managed via server environment configuration.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose an administrator passcode of at least 6 characters.' });
      return;
    }

    const existingHash = db
      .prepare("SELECT value FROM system_config WHERE key = 'admin_passcode_hash'")
      .get() as { value: string } | undefined;
    if (existingHash?.value) {
      res.status(409).json({ error: 'SOC Administrator passcode has already been claimed.' });
      return;
    }

    const hash = await bcrypt.hash(passcode, 10);
    const insertResult = db
      .prepare("INSERT OR IGNORE INTO system_config (key, value, updated_at) VALUES ('admin_passcode_hash', ?, ?)")
      .run(hash, new Date().toISOString());

    if (insertResult.changes === 0) {
      res.status(409).json({ error: 'SOC Administrator passcode was already claimed.' });
      return;
    }

    let adminUser = db
      .prepare("SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE username = 'soc_admin'")
      .get() as
      | {
          id: number;
          username: string;
          display_name: string;
          role: 'admin';
          bio: string;
          avatar_url: string;
          created_at: string;
        }
      | undefined;

    if (!adminUser) {
      const r = db
        .prepare(
          `INSERT INTO users (username, display_name, role, bio, avatar_url, password_hash, is_simulated, created_at)
           VALUES ('soc_admin', 'SOC Moderator', 'admin', 'Lead Security Operations Center reviewer.', '', ?, 0, ?)`
        )
        .run(hash, new Date().toISOString());
      adminUser = db
        .prepare('SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE id = ?')
        .get(Number(r.lastInsertRowid)) as typeof adminUser;
    }

    appendAuditLog(adminUser!.id, 'soc_admin', 'ADMIN_CLAIMED', 'system', 'soc_admin', 'First-run SOC administrator passcode configured.');
    const token = signToken({ userId: adminUser!.id, username: 'soc_admin', role: 'admin' });
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Administrator passcode is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    let authorized = false;

    if (envPasscode) {
      const a = crypto.createHash('sha256').update(passcode).digest();
      const b = crypto.createHash('sha256').update(envPasscode).digest();
      authorized = crypto.timingSafeEqual(a, b);
    } else {
      const row = db
        .prepare("SELECT value FROM system_config WHERE key = 'admin_passcode_hash'")
        .get() as { value: string } | undefined;
      if (!row?.value) {
        res.status(409).json({ error: 'Admin passcode not yet configured. Complete first-run setup.' });
        return;
      }
      authorized = await bcrypt.compare(passcode, row.value);
    }

    if (!authorized) {
      res.status(401).json({ error: 'Invalid SOC administrator passcode.' });
      return;
    }

    let adminUser = db
      .prepare("SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE username = 'soc_admin'")
      .get() as
      | {
          id: number;
          username: string;
          display_name: string;
          role: 'admin';
          bio: string;
          avatar_url: string;
          created_at: string;
        }
      | undefined;

    if (!adminUser) {
      const r = db
        .prepare(
          `INSERT INTO users (username, display_name, role, bio, avatar_url, password_hash, is_simulated, created_at)
           VALUES ('soc_admin', 'SOC Moderator', 'admin', 'Lead Security Operations Center reviewer.', '', NULL, 0, ?)`
        )
        .run(new Date().toISOString());
      adminUser = db
        .prepare('SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE id = ?')
        .get(Number(r.lastInsertRowid)) as typeof adminUser;
    }

    const token = signToken({ userId: adminUser!.id, username: 'soc_admin', role: 'admin' });
    res.json({ token, user: adminUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const user = db
      .prepare('SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE id = ?')
      .get(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    res.json({ user });
  });

  // ---------------------------------------------------------------------------
  // Posts Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/posts', (_req, res) => {
    const posts = db
      .prepare(
        `SELECT
           p.id, p.user_id, p.title, p.content, p.post_type, p.media_url, p.created_at,
           u.username, u.display_name, u.avatar_url,
           (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
           (SELECT COUNT(*) FROM comments c
            JOIN detections d ON d.comment_id = c.id
            WHERE c.post_id = p.id AND d.is_flagged = 1) AS flagged_count
         FROM posts p
         JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC, p.id DESC`
      )
      .all();
    res.json({ posts });
  });

  app.get('/api/posts/:postId', (req, res) => {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }
    const post = db
      .prepare(
        `SELECT
           p.id, p.user_id, p.title, p.content, p.post_type, p.media_url, p.created_at,
           u.username, u.display_name, u.avatar_url,
           (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
           (SELECT COUNT(*) FROM comments c
            JOIN detections d ON d.comment_id = c.id
            WHERE c.post_id = p.id AND d.is_flagged = 1) AS flagged_count
         FROM posts p
         JOIN users u ON u.id = p.user_id
         WHERE p.id = ?`
      )
      .get(postId);

    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    res.json({ post });
  });

  app.post('/api/posts', requireAuth, (req: AuthRequest, res) => {
    upload.single('media')(req, res, (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message || 'File upload validation failed.' });
        return;
      }

      const title = sanitizeText(req.body?.title, 140);
      const content = sanitizeText(req.body?.content, 3000);
      if (!title || title.length < 3) {
        if (req.file) fs.unlinkSync(req.file.path);
        res.status(400).json({ error: 'Post title must be at least 3 characters.' });
        return;
      }
      if (!content || content.length < 5) {
        if (req.file) fs.unlinkSync(req.file.path);
        res.status(400).json({ error: 'Post content must be at least 5 characters.' });
        return;
      }

      let postType: 'text' | 'video' | 'image' = 'text';
      let mediaUrl: string | null = null;

      if (req.file) {
        const mapping = ALLOWED_MIME_TO_EXT[req.file.mimetype];
        postType = mapping ? mapping.postType : 'video';
        mediaUrl = `/uploads/${req.file.filename}`;
      }

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO posts (user_id, title, content, post_type, media_url, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(req.auth!.userId, title, content, postType, mediaUrl, createdAt);

      const postId = Number(result.lastInsertRowid);
      const post = db
        .prepare(
          `SELECT p.*, u.username, u.display_name, u.avatar_url,
                  0 AS comment_count, 0 AS flagged_count
           FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`
        )
        .get(postId);

      appendAuditLog(req.auth!.userId, req.auth!.username, 'POST_CREATED', 'post', String(postId), `Created ${postType} post: ${title}`);
      res.status(201).json({ post });
    });
  });

  // ---------------------------------------------------------------------------
  // Comments & Automatic AI Cyberbullying Detection
  // ---------------------------------------------------------------------------
  app.get('/api/posts/:postId/comments', (req, res) => {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const comments = db
      .prepare(
        `SELECT
           c.id, c.post_id, c.user_id, c.content, c.created_at,
           u.username, u.display_name, u.avatar_url,
           d.id AS detection_id, d.category, d.confidence, d.is_flagged,
           d.model_version, d.inference_mode, d.review_status, d.rationale, d.detected_at,
           e.case_id, e.sha256_hash, e.tx_hash, e.chain_mode
         FROM comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN detections d ON d.comment_id = c.id
         LEFT JOIN evidence e ON e.comment_id = c.id
         WHERE c.post_id = ?
         ORDER BY c.created_at ASC, c.id ASC`
      )
      .all(postId);

    res.json({ comments });
  });

  app.post('/api/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.body?.post_id);
      const content = sanitizeText(req.body?.content, 1500);

      if (!Number.isInteger(postId) || postId <= 0) {
        res.status(400).json({ error: 'Valid post_id is required.' });
        return;
      }
      if (!content || content.length < 2) {
        res.status(400).json({ error: 'Comment text must be at least 2 characters.' });
        return;
      }

      const post = db.prepare('SELECT id, title FROM posts WHERE id = ?').get(postId) as
        | { id: number; title: string }
        | undefined;
      if (!post) {
        res.status(404).json({ error: 'Target post not found.' });
        return;
      }

      const now = new Date().toISOString();
      const commentInsert = db
        .prepare('INSERT INTO comments (post_id, user_id, content, created_at) VALUES (?, ?, ?, ?)')
        .run(postId, req.auth!.userId, content, now);
      const commentId = Number(commentInsert.lastInsertRowid);

      // Step 1: Analyze comment with AI classifier
      const classification = await analyzeCommentText(content);
      const reviewStatus = classification.is_flagged ? 'pending_review' : 'not_required';

      const detectionInsert = db
        .prepare(
          `INSERT INTO detections (
             comment_id, category, confidence, is_flagged,
             model_version, inference_mode, review_status, rationale, detected_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          commentId,
          classification.category,
          classification.confidence,
          classification.is_flagged ? 1 : 0,
          classification.model_version,
          classification.inference_mode,
          reviewStatus,
          classification.rationale,
          now
        );
      const detectionId = Number(detectionInsert.lastInsertRowid);

      let evidenceRecord: Record<string, unknown> | null = null;

      // Step 2: If flagged, automatically create digital evidence + SHA-256 + register on blockchain
      if (classification.is_flagged) {
        const caseId = nextCaseId();
        const canonical = buildCanonicalEvidence({
          case_id: caseId,
          comment_id: commentId,
          post_id: postId,
          public_username: req.auth!.username,
          comment_snapshot: content,
          category: classification.category,
          confidence: classification.confidence,
          evidence_timestamp: now,
        });

        const chainReceipt = await registerEvidenceOnChain(caseId, canonical.sha256Hash);

        db.prepare(
          `INSERT INTO evidence (
             case_id, comment_id, post_id, detection_id, public_username,
             comment_snapshot, category, confidence, evidence_timestamp,
             canonical_payload, sha256_hash, tx_hash, block_number,
             chain_mode, blockchain_status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          caseId,
          commentId,
          postId,
          detectionId,
          req.auth!.username,
          content,
          classification.category,
          classification.confidence,
          now,
          canonical.canonicalPayload,
          canonical.sha256Hash,
          chainReceipt.tx_hash,
          chainReceipt.block_number,
          chainReceipt.chain_mode,
          chainReceipt.blockchain_status,
          now
        );

        evidenceRecord = db.prepare('SELECT * FROM evidence WHERE case_id = ?').get(caseId) as Record<
          string,
          unknown
        >;

        appendAuditLog(
          req.auth!.userId,
          req.auth!.username,
          'AUTO_EVIDENCE_CREATED',
          'evidence',
          caseId,
          `Comment #${commentId} flagged as ${classification.category} (${(classification.confidence * 100).toFixed(1)}%). Hash registered via ${chainReceipt.chain_mode}.`
        );
      }

      const fullComment = db
        .prepare(
          `SELECT
             c.id, c.post_id, c.user_id, c.content, c.created_at,
             u.username, u.display_name, u.avatar_url,
             d.id AS detection_id, d.category, d.confidence, d.is_flagged,
             d.model_version, d.inference_mode, d.review_status, d.rationale, d.detected_at,
             e.case_id, e.sha256_hash, e.tx_hash, e.chain_mode
           FROM comments c
           JOIN users u ON u.id = c.user_id
           LEFT JOIN detections d ON d.comment_id = c.id
           LEFT JOIN evidence e ON e.comment_id = c.id
           WHERE c.id = ?`
        )
        .get(commentId);

      res.status(201).json({ comment: fullComment, evidence: evidenceRecord });
    } catch (err) {
      console.error('Error creating comment:', err);
      res.status(500).json({ error: 'Failed to process comment.' });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Detection Lab & Results Endpoints
  // ---------------------------------------------------------------------------
  app.post('/api/detection/analyze', verifyTokenOptional, async (req: AuthRequest, res) => {
    const text = sanitizeText(req.body?.text, 1500);
    if (!text || text.length < 2) {
      res.status(400).json({ error: 'Please provide text (at least 2 characters) to analyze.' });
      return;
    }
    const result = await analyzeCommentText(text);
    res.json({
      text,
      ...result,
      detected_at: new Date().toISOString(),
      disclaimer: 'AI classification is a probabilistic moderation indicator requiring human review, not proof of wrongdoing.',
    });
  });

  app.get('/api/detection/results', (req, res) => {
    const category = sanitizeText(req.query.category, 40);
    const status = sanitizeText(req.query.review_status, 30);

    const categoryAliasMap: Record<string, string[]> = {
      'Non-bullying': ['Non-bullying', 'Normal'],
      'Insulting Language': ['Insulting Language', 'Insulting', 'Toxic'],
      Harassment: ['Harassment', 'Cyberbullying'],
      'Threatening Language': ['Threatening Language', 'Threatening'],
      'Hate-related Language': ['Hate-related Language', 'Hate Speech'],
    };

    const platformRows = db
      .prepare(
        `SELECT
           d.id, d.comment_id, d.category, d.confidence, d.is_flagged,
           d.model_version, d.inference_mode, d.review_status, d.rationale, d.detected_at,
           d.detected_at AS sort_at,
           c.content AS original_comment, c.post_id,
           u.username AS public_username,
           p.title AS post_title,
           e.case_id, e.sha256_hash, e.tx_hash, e.chain_mode,
           'platform' AS source,
           NULL AS video_id,
           NULL AS video_url,
           NULL AS severity
         FROM detections d
         JOIN comments c ON c.id = d.comment_id
         JOIN users u ON u.id = c.user_id
         JOIN posts p ON p.id = c.post_id
         LEFT JOIN evidence e ON e.detection_id = d.id`
      )
      .all() as Record<string, any>[];

    const youtubeRows = db
      .prepare(
        `SELECT
           yc.id, yc.id AS comment_id, yc.ai_category AS category, yc.confidence,
           yc.is_harmful AS is_flagged, yc.model_version, yc.inference_mode,
           yc.review_status, yc.reason AS rationale, yc.published_at AS detected_at,
           yc.collected_at AS sort_at,
           yc.comment_text AS original_comment, NULL AS post_id,
           yc.author_display_name AS public_username,
           ('YouTube Video ' || yc.video_id) AS post_title,
           ye.case_id, ye.sha256_hash, ye.tx_hash, ye.chain_mode,
           'youtube' AS source,
           yc.video_id,
           yc.video_url,
           yc.severity
         FROM youtube_comments yc
         LEFT JOIN youtube_evidence ye ON ye.youtube_comment_id = yc.youtube_comment_id`
      )
      .all() as Record<string, any>[];

    let combined = [...platformRows, ...youtubeRows];

    if (category && category !== 'All') {
      const allowed = categoryAliasMap[category] || [category];
      combined = combined.filter((row) => allowed.includes(String(row.category)));
    }
    if (status && status !== 'All') {
      combined = combined.filter((row) => row.review_status === status);
    }

    combined.sort((a, b) => {
      const ta = new Date(a.sort_at || a.detected_at || 0).getTime();
      const tb = new Date(b.sort_at || b.detected_at || 0).getTime();
      if (tb !== ta) return tb - ta;
      return Number(b.id) - Number(a.id);
    });

    res.json({ results: combined });
  });

  // ---------------------------------------------------------------------------
  // Digital Evidence & Blockchain Verification Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/evidence', (_req, res) => {
    const records = db
      .prepare(
        `SELECT
           e.*,
           d.review_status, d.model_version, d.inference_mode, d.rationale,
           p.title AS post_title,
           comp.status AS complaint_status,
           ar.decision AS admin_decision, ar.notes AS admin_notes, ar.reviewed_at
         FROM evidence e
         JOIN detections d ON d.id = e.detection_id
         JOIN posts p ON p.id = e.post_id
         LEFT JOIN complaints comp ON comp.case_id = e.case_id
         LEFT JOIN admin_reviews ar ON ar.id = (
           SELECT id FROM admin_reviews WHERE case_id = e.case_id ORDER BY id DESC LIMIT 1
         )
         ORDER BY e.created_at DESC`
      )
      .all();
    res.json({ evidence: records });
  });

  app.get('/api/evidence/:caseId', (req, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);

    if (caseId.toUpperCase().startsWith('YT-')) {
      const ytRecord = db
        .prepare(
          `SELECT
             ye.*,
             ye.channel_display_name AS public_username,
             ye.comment_text AS comment_snapshot,
             ye.ai_category AS category,
             ye.collected_at AS evidence_timestamp,
             ye.reason AS rationale,
             ('YouTube Video ' || ye.video_id) AS post_title,
             yc.model_version, yc.inference_mode,
             ycomp.complaint_id, ycomp.reason AS complaint_reason, ycomp.status AS complaint_status,
             'youtube' AS source
           FROM youtube_evidence ye
           LEFT JOIN youtube_comments yc ON yc.id = ye.youtube_comment_row_id
           LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id
           WHERE ye.case_id = ?`
        )
        .get(caseId);

      if (!ytRecord) {
        res.status(404).json({ error: 'YouTube evidence case not found.' });
        return;
      }

      const history = db
        .prepare('SELECT * FROM audit_logs WHERE target_id = ? ORDER BY created_at DESC')
        .all(caseId);

      res.json({ evidence: ytRecord, reviews: [], history });
      return;
    }

    const record = db
      .prepare(
        `SELECT
           e.*,
           d.review_status, d.model_version, d.inference_mode, d.rationale,
           p.title AS post_title, p.post_type,
           comp.id AS complaint_id, comp.reason AS complaint_reason, comp.status AS complaint_status,
           ar.decision AS admin_decision, ar.notes AS admin_notes, ar.reviewed_at,
           'platform' AS source
         FROM evidence e
         JOIN detections d ON d.id = e.detection_id
         JOIN posts p ON p.id = e.post_id
         LEFT JOIN complaints comp ON comp.case_id = e.case_id
         LEFT JOIN admin_reviews ar ON ar.id = (
           SELECT id FROM admin_reviews WHERE case_id = e.case_id ORDER BY id DESC LIMIT 1
         )
         WHERE e.case_id = ?`
      )
      .get(caseId);

    if (!record) {
      res.status(404).json({ error: 'Evidence case not found.' });
      return;
    }

    const reviews = db
      .prepare(
        `SELECT ar.*, u.username AS admin_username
         FROM admin_reviews ar
         JOIN users u ON u.id = ar.admin_user_id
         WHERE ar.case_id = ?
         ORDER BY ar.reviewed_at DESC`
      )
      .all(caseId);

    const history = db
      .prepare('SELECT * FROM audit_logs WHERE target_id = ? ORDER BY created_at DESC')
      .all(caseId);

    res.json({ evidence: record, reviews, history });
  });

  app.post('/api/evidence/:caseId/verify', async (req, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);
    const record = db.prepare('SELECT * FROM evidence WHERE case_id = ?').get(caseId) as
      | {
          case_id: string;
          comment_id: number;
          post_id: number;
          public_username: string;
          comment_snapshot: string;
          category: string;
          confidence: number;
          evidence_timestamp: string;
          canonical_payload: string;
          sha256_hash: string;
          tx_hash: string;
          block_number: number;
          chain_mode: string;
        }
      | undefined;

    if (!record) {
      res.status(404).json({ error: 'Evidence case not found.' });
      return;
    }

    const recomputed = buildCanonicalEvidence({
      case_id: record.case_id,
      comment_id: record.comment_id,
      post_id: record.post_id,
      public_username: record.public_username,
      comment_snapshot: record.comment_snapshot,
      category: record.category,
      confidence: record.confidence,
      evidence_timestamp: record.evidence_timestamp,
    });

    const hashMatches = recomputed.sha256Hash === record.sha256_hash;
    const chainCheck = await verifyEvidenceOnChain(
      record.case_id,
      recomputed.sha256Hash,
      record.tx_hash,
      record.block_number,
      record.chain_mode
    );

    res.json({
      case_id: record.case_id,
      hash_matches: hashMatches,
      recomputed_hash: recomputed.sha256Hash,
      stored_hash: record.sha256_hash,
      canonical_payload: recomputed.canonicalPayload,
      ...chainCheck,
      verified_at: new Date().toISOString(),
    });
  });

  app.get('/api/blockchain/ledger', (_req, res) => {
    const records = db
      .prepare(
        `SELECT case_id, sha256_hash, tx_hash, block_number, chain_mode, blockchain_status, evidence_timestamp, category
         FROM evidence ORDER BY block_number DESC`
      )
      .all();

    const youtubeRecords = db
      .prepare(
        `SELECT
           ye.case_id,
           yc.complaint_id,
           ye.video_id,
           ye.youtube_comment_id,
           ye.sha256_hash,
           COALESCE(yc.tx_hash, ye.tx_hash) AS tx_hash,
           COALESCE(yc.block_number, ye.block_number) AS block_number,
           COALESCE(yc.chain_mode, ye.chain_mode) AS chain_mode,
           yc.status AS complaint_status,
           ye.collected_at AS evidence_timestamp,
           ye.ai_category AS category,
           ye.severity
         FROM youtube_evidence ye
         LEFT JOIN youtube_complaints yc ON yc.case_id = ye.case_id
         WHERE ye.tx_hash IS NOT NULL OR yc.tx_hash IS NOT NULL
         ORDER BY COALESCE(yc.block_number, ye.block_number) DESC`
      )
      .all();

    res.json({
      ganache_configured: isGanacheConfigured(),
      contract_name: 'EvidenceRegistry.sol',
      records,
      youtube_records: youtubeRecords,
    });
  });

  // ---------------------------------------------------------------------------
  // Complaints & PDF Report Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/complaints', verifyTokenOptional, (req: AuthRequest, res) => {
    const isAdmin = req.auth?.role === 'admin';
    const userId = req.auth?.userId;

    let sql = `
      SELECT
        comp.*,
        u.username AS reporter_username,
        e.public_username AS accused_public_username,
        e.comment_snapshot, e.category, e.confidence, e.sha256_hash,
        e.tx_hash, e.block_number, e.chain_mode, e.post_id,
        p.title AS post_title,
        ar.decision AS admin_decision, ar.notes AS admin_notes, ar.reviewed_at
      FROM complaints comp
      JOIN users u ON u.id = comp.reporter_user_id
      JOIN evidence e ON e.id = comp.evidence_id
      JOIN posts p ON p.id = e.post_id
      LEFT JOIN admin_reviews ar ON ar.id = (
        SELECT id FROM admin_reviews WHERE case_id = comp.case_id ORDER BY id DESC LIMIT 1
      )
    `;

    if (userId && !isAdmin) {
      sql += ' WHERE comp.reporter_user_id = ? OR p.user_id = ?';
      sql += ' ORDER BY comp.created_at DESC';
      res.json({ complaints: db.prepare(sql).all(userId, userId) });
      return;
    }

    sql += ' ORDER BY comp.created_at DESC';
    res.json({ complaints: db.prepare(sql).all() });
  });

  app.post('/api/complaints', requireAuth, async (req: AuthRequest, res) => {
    try {
      const commentId = Number(req.body?.comment_id);
      const reason = sanitizeText(req.body?.reason, 500);

      if (!Number.isInteger(commentId) || commentId <= 0) {
        res.status(400).json({ error: 'Valid comment_id is required.' });
        return;
      }
      if (!reason || reason.length < 8) {
        res.status(400).json({ error: 'Please provide a brief complaint description (at least 8 characters).' });
        return;
      }

      const commentRow = db
        .prepare(
          `SELECT c.id, c.post_id, c.content, c.created_at, u.username
           FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`
        )
        .get(commentId) as
        | { id: number; post_id: number; content: string; created_at: string; username: string }
        | undefined;

      if (!commentRow) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }

      let evidenceRow = db.prepare('SELECT * FROM evidence WHERE comment_id = ?').get(commentId) as
        | { id: number; case_id: string }
        | undefined;

      const now = new Date().toISOString();

      if (!evidenceRow) {
        let detection = db.prepare('SELECT * FROM detections WHERE comment_id = ?').get(commentId) as
          | { id: number; category: string; confidence: number }
          | undefined;

        if (!detection) {
          const cls = await analyzeCommentText(commentRow.content);
          const detRes = db
            .prepare(
              `INSERT INTO detections (
                 comment_id, category, confidence, is_flagged,
                 model_version, inference_mode, review_status, rationale, detected_at
               ) VALUES (?, ?, ?, 1, ?, ?, 'pending_review', ?, ?)`
            )
            .run(
              commentId,
              cls.category,
              cls.confidence,
              cls.model_version,
              cls.inference_mode,
              'User-reported comment escalated for SOC review.',
              now
            );
          detection = { id: Number(detRes.lastInsertRowid), category: cls.category, confidence: cls.confidence };
        } else {
          db.prepare("UPDATE detections SET is_flagged = 1, review_status = 'pending_review' WHERE id = ?").run(
            detection.id
          );
        }

        const caseId = nextCaseId();
        const canonical = buildCanonicalEvidence({
          case_id: caseId,
          comment_id: commentId,
          post_id: commentRow.post_id,
          public_username: commentRow.username,
          comment_snapshot: commentRow.content,
          category: detection.category,
          confidence: detection.confidence,
          evidence_timestamp: now,
        });
        const chainReceipt = await registerEvidenceOnChain(caseId, canonical.sha256Hash);

        const evInsert = db
          .prepare(
            `INSERT INTO evidence (
               case_id, comment_id, post_id, detection_id, public_username,
               comment_snapshot, category, confidence, evidence_timestamp,
               canonical_payload, sha256_hash, tx_hash, block_number,
               chain_mode, blockchain_status, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            caseId,
            commentId,
            commentRow.post_id,
            detection.id,
            commentRow.username,
            commentRow.content,
            detection.category,
            detection.confidence,
            now,
            canonical.canonicalPayload,
            canonical.sha256Hash,
            chainReceipt.tx_hash,
            chainReceipt.block_number,
            chainReceipt.chain_mode,
            chainReceipt.blockchain_status,
            now
          );
        evidenceRow = { id: Number(evInsert.lastInsertRowid), case_id: caseId };
      }

      const existingComplaint = db
        .prepare('SELECT id FROM complaints WHERE case_id = ?')
        .get(evidenceRow.case_id);
      if (existingComplaint) {
        res.status(409).json({ error: `A complaint for case ${evidenceRow.case_id} already exists.` });
        return;
      }

      db.prepare(
        `INSERT INTO complaints (case_id, reporter_user_id, evidence_id, reason, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending_review', ?, ?)`
      ).run(evidenceRow.case_id, req.auth!.userId, evidenceRow.id, reason, now, now);

      appendAuditLog(
        req.auth!.userId,
        req.auth!.username,
        'COMPLAINT_SUBMITTED',
        'evidence',
        evidenceRow.case_id,
        `User @${req.auth!.username} submitted complaint for moderator review.`
      );

      const complaint = db.prepare('SELECT * FROM complaints WHERE case_id = ?').get(evidenceRow.case_id);
      res.status(201).json({ complaint });
    } catch (err) {
      console.error('Complaint submission error:', err);
      res.status(500).json({ error: 'Failed to submit complaint.' });
    }
  });

  app.get('/api/complaints/:caseId/pdf', requireAuth, async (req: AuthRequest, res) => {
    try {
      const caseId = sanitizeText(req.params.caseId, 32);
      const record = db
        .prepare(
          `SELECT
             e.*,
             d.review_status,
             p.title AS post_title, p.user_id AS post_owner_id,
             comp.reporter_user_id, comp.status AS complaint_status,
             ar.decision AS admin_decision, ar.notes AS admin_notes, ar.reviewed_at
           FROM evidence e
           JOIN detections d ON d.id = e.detection_id
           JOIN posts p ON p.id = e.post_id
           LEFT JOIN complaints comp ON comp.case_id = e.case_id
           LEFT JOIN admin_reviews ar ON ar.id = (
             SELECT id FROM admin_reviews WHERE case_id = e.case_id ORDER BY id DESC LIMIT 1
           )
           WHERE e.case_id = ?`
        )
        .get(caseId) as
        | {
            case_id: string;
            comment_id: number;
            post_id: number;
            public_username: string;
            comment_snapshot: string;
            category: string;
            confidence: number;
            evidence_timestamp: string;
            sha256_hash: string;
            tx_hash: string;
            block_number: number;
            chain_mode: string;
            review_status: string;
            post_title: string;
            post_owner_id: number;
            reporter_user_id: number | null;
            complaint_status: string | null;
            admin_decision: string | null;
            admin_notes: string | null;
            reviewed_at: string | null;
          }
        | undefined;

      if (!record) {
        res.status(404).json({ error: 'Evidence case not found.' });
        return;
      }

      const isAuthorized =
        req.auth!.role === 'admin' ||
        record.reporter_user_id === req.auth!.userId ||
        record.post_owner_id === req.auth!.userId;

      if (!isAuthorized) {
        res.status(403).json({ error: 'Access denied for this case PDF report.' });
        return;
      }

      if (record.review_status !== 'approved' && record.admin_decision !== 'approved') {
        res.status(400).json({ error: 'PDF evidence report is only available after administrator approval.' });
        return;
      }

      const recomputed = buildCanonicalEvidence({
        case_id: record.case_id,
        comment_id: record.comment_id,
        post_id: record.post_id,
        public_username: record.public_username,
        comment_snapshot: record.comment_snapshot,
        category: record.category,
        confidence: record.confidence,
        evidence_timestamp: record.evidence_timestamp,
      });

      const chainCheck = await verifyEvidenceOnChain(
        record.case_id,
        recomputed.sha256Hash,
        record.tx_hash,
        record.block_number,
        record.chain_mode
      );

      const pdfBuffer = await generateEvidencePdfBuffer({
        caseId: record.case_id,
        generatedAt: new Date().toISOString(),
        publicUsername: record.public_username,
        postId: record.post_id,
        postTitle: record.post_title,
        originalComment: record.comment_snapshot,
        category: record.category,
        confidence: record.confidence,
        sha256Hash: record.sha256_hash,
        txHash: record.tx_hash,
        blockNumber: record.block_number,
        chainMode: record.chain_mode,
        blockchainVerified: recomputed.sha256Hash === record.sha256_hash && chainCheck.blockchain_verified,
        adminDecision: record.admin_decision || 'approved',
        adminNotes: record.admin_notes || 'Approved by SOC moderator.',
        reviewedAt: record.reviewed_at || new Date().toISOString(),
      });

      appendAuditLog(
        req.auth!.userId,
        req.auth!.username,
        'PDF_REPORT_DOWNLOADED',
        'evidence',
        record.case_id,
        `Generated downloadable PDF evidence report for ${record.case_id}.`
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="CyberShield_Evidence_${record.case_id}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('PDF generation failed:', err);
      res.status(500).json({ error: 'Failed to generate PDF evidence report.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin SOC Dashboard & Review Routes
  // ---------------------------------------------------------------------------
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    const counts = {
      total_users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
      total_posts: (db.prepare('SELECT COUNT(*) AS c FROM posts').get() as { c: number }).c,
      total_comments_analyzed:
        (db.prepare('SELECT COUNT(*) AS c FROM detections').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_comments').get() as { c: number }).c,
      total_flagged_comments:
        (db.prepare('SELECT COUNT(*) AS c FROM detections WHERE is_flagged = 1').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_comments WHERE is_harmful = 1').get() as { c: number }).c,
      pending_cases:
        (db.prepare("SELECT COUNT(*) AS c FROM detections WHERE review_status = 'pending_review'").get() as { c: number }).c +
        (db.prepare("SELECT COUNT(*) AS c FROM youtube_evidence WHERE review_status = 'pending_review'").get() as { c: number }).c,
      approved_cases:
        (db.prepare("SELECT COUNT(*) AS c FROM detections WHERE review_status = 'approved'").get() as { c: number }).c +
        (db.prepare("SELECT COUNT(*) AS c FROM youtube_evidence WHERE review_status = 'approved'").get() as { c: number }).c,
      rejected_cases:
        (db.prepare("SELECT COUNT(*) AS c FROM detections WHERE review_status = 'rejected'").get() as { c: number }).c +
        (db.prepare("SELECT COUNT(*) AS c FROM youtube_evidence WHERE review_status = 'rejected'").get() as { c: number }).c,
      blockchain_records:
        (db.prepare('SELECT COUNT(*) AS c FROM evidence').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_evidence WHERE tx_hash IS NOT NULL').get() as { c: number }).c,
    };

    const platCats = db
      .prepare('SELECT category, COUNT(*) AS count FROM detections GROUP BY category')
      .all() as { category: string; count: number }[];
    const ytCats = db
      .prepare('SELECT ai_category AS category, COUNT(*) AS count FROM youtube_comments GROUP BY ai_category')
      .all() as { category: string; count: number }[];

    const catMap = new Map<string, number>();
    for (const row of [...platCats, ...ytCats]) {
      catMap.set(row.category, (catMap.get(row.category) || 0) + Number(row.count));
    }
    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const platRecent = db
      .prepare(
        `SELECT
           d.id, d.category, d.confidence, d.is_flagged, d.review_status, d.detected_at,
           d.detected_at AS sort_at,
           c.content, u.username, e.case_id, 'platform' AS source
         FROM detections d
         JOIN comments c ON c.id = d.comment_id
         JOIN users u ON u.id = c.user_id
         LEFT JOIN evidence e ON e.detection_id = d.id
         ORDER BY d.detected_at DESC, d.id DESC
         LIMIT 12`
      )
      .all() as Record<string, any>[];

    const ytRecent = db
      .prepare(
        `SELECT
           yc.id, yc.ai_category AS category, yc.confidence, yc.is_harmful AS is_flagged,
           yc.review_status, yc.published_at AS detected_at, yc.collected_at AS sort_at,
           yc.comment_text AS content, yc.author_display_name AS username,
           ye.case_id, 'youtube' AS source
         FROM youtube_comments yc
         LEFT JOIN youtube_evidence ye ON ye.youtube_comment_id = yc.youtube_comment_id
         ORDER BY yc.collected_at DESC, yc.id DESC
         LIMIT 12`
      )
      .all() as Record<string, any>[];

    const recentActivity = [...platRecent, ...ytRecent]
      .sort((a, b) => {
        const ta = new Date(a.sort_at || a.detected_at || 0).getTime();
        const tb = new Date(b.sort_at || b.detected_at || 0).getTime();
        return tb - ta;
      })
      .slice(0, 12);

    const auditLogs = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 20')
      .all();

    res.json({ counts, categoryBreakdown, recentActivity, auditLogs });
  });

  app.get('/api/admin/cases', requireAdmin, (_req, res) => {
    const platCases = db
      .prepare(
        `SELECT
           e.*,
           d.review_status, d.model_version, d.inference_mode, d.rationale,
           p.title AS post_title,
           comp.id AS complaint_id, comp.reason AS complaint_reason, comp.status AS complaint_status,
           ar.decision AS admin_decision, ar.notes AS admin_notes, ar.reviewed_at,
           'platform' AS source,
           NULL AS video_id,
           NULL AS video_url,
           NULL AS severity
         FROM evidence e
         JOIN detections d ON d.id = e.detection_id
         JOIN posts p ON p.id = e.post_id
         LEFT JOIN complaints comp ON comp.case_id = e.case_id
         LEFT JOIN admin_reviews ar ON ar.id = (
           SELECT id FROM admin_reviews WHERE case_id = e.case_id ORDER BY id DESC LIMIT 1
         )`
      )
      .all() as Record<string, any>[];

    const ytCases = db
      .prepare(
        `SELECT
           ye.id, ye.case_id, ye.youtube_comment_row_id AS comment_id,
           NULL AS post_id, NULL AS detection_id,
           ye.channel_display_name AS public_username,
           ye.comment_text AS comment_snapshot,
           ye.ai_category AS category,
           ye.confidence,
           ye.collected_at AS evidence_timestamp,
           ye.canonical_payload, ye.sha256_hash, ye.tx_hash, ye.block_number, ye.chain_mode,
           CASE WHEN ye.tx_hash IS NOT NULL THEN 'registered' ELSE 'unregistered' END AS blockchain_status,
           ye.created_at,
           ye.review_status,
           COALESCE(yc.model_version, 'yt-bert-pipeline') AS model_version,
           COALESCE(yc.inference_mode, 'heuristic-demo') AS inference_mode,
           ye.reason AS rationale,
           ('YouTube Video ' || ye.video_id) AS post_title,
           ycomp.complaint_id, ycomp.reason AS complaint_reason, ycomp.status AS complaint_status,
           ye.admin_decision, ye.admin_notes, ye.reviewed_at,
           'youtube' AS source,
           ye.video_id,
           ye.video_url,
           ye.severity
         FROM youtube_evidence ye
         LEFT JOIN youtube_comments yc ON yc.id = ye.youtube_comment_row_id
         LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id`
      )
      .all() as Record<string, any>[];

    const cases = [...platCases, ...ytCases].sort((a, b) => {
      const pa = a.review_status === 'pending_review' ? 0 : 1;
      const pb = b.review_status === 'pending_review' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    res.json({ cases });
  });

  app.post('/api/admin/cases/:caseId/review', requireAdmin, (req: AuthRequest, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);
    const decision = req.body?.decision;
    const notes = sanitizeText(req.body?.notes, 1000);

    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Decision must be either "approved" or "rejected".' });
      return;
    }
    if (!notes || notes.length < 4) {
      res.status(400).json({ error: 'Please include review justification notes (at least 4 characters).' });
      return;
    }

    const now = new Date().toISOString();

    if (caseId.toUpperCase().startsWith('YT-')) {
      const ytEv = db
        .prepare('SELECT id, youtube_comment_row_id FROM youtube_evidence WHERE case_id = ?')
        .get(caseId) as { id: number; youtube_comment_row_id: number } | undefined;

      if (!ytEv) {
        res.status(404).json({ error: 'YouTube evidence case not found.' });
        return;
      }

      db.prepare(
        `UPDATE youtube_evidence
         SET review_status = ?, admin_decision = ?, admin_notes = ?, reviewed_at = ?
         WHERE id = ?`
      ).run(decision, decision, notes, now, ytEv.id);

      db.prepare('UPDATE youtube_comments SET review_status = ? WHERE id = ?').run(
        decision,
        ytEv.youtube_comment_row_id
      );

      const complaintStatus = decision === 'approved' ? 'Verified' : 'Rejected';
      db.prepare(
        'UPDATE youtube_complaints SET status = ?, reviewer_notes = ?, updated_at = ? WHERE case_id = ?'
      ).run(complaintStatus, notes, now, caseId);

      appendAuditLog(
        req.auth!.userId,
        req.auth!.username,
        decision === 'approved' ? 'CASE_APPROVED' : 'CASE_REJECTED',
        'youtube_evidence',
        caseId,
        `SOC decision on YouTube evidence: ${decision}. Notes: ${notes}`
      );

      res.json({ ok: true, case_id: caseId, decision, reviewed_at: now });
      return;
    }

    const evidenceRow = db
      .prepare('SELECT id, detection_id FROM evidence WHERE case_id = ?')
      .get(caseId) as { id: number; detection_id: number } | undefined;

    if (!evidenceRow) {
      res.status(404).json({ error: 'Evidence case not found.' });
      return;
    }

    db.prepare('UPDATE detections SET review_status = ? WHERE id = ?').run(decision, evidenceRow.detection_id);
    db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE case_id = ?').run(decision, now, caseId);

    db.prepare(
      `INSERT INTO admin_reviews (case_id, admin_user_id, decision, notes, reviewed_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(caseId, req.auth!.userId, decision, notes, now);

    appendAuditLog(
      req.auth!.userId,
      req.auth!.username,
      decision === 'approved' ? 'CASE_APPROVED' : 'CASE_REJECTED',
      'evidence',
      caseId,
      `SOC decision: ${decision}. Notes: ${notes}`
    );

    res.json({ ok: true, case_id: caseId, decision, reviewed_at: now });
  });

  // ---------------------------------------------------------------------------
  // Analytics & Profile Routes
  // ---------------------------------------------------------------------------
  app.get('/api/analytics', (_req, res) => {
    const totals = {
      users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
      posts: (db.prepare('SELECT COUNT(*) AS c FROM posts').get() as { c: number }).c,
      comments:
        (db.prepare('SELECT COUNT(*) AS c FROM comments').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_comments').get() as { c: number }).c,
      flagged:
        (db.prepare('SELECT COUNT(*) AS c FROM detections WHERE is_flagged = 1').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_comments WHERE is_harmful = 1').get() as { c: number }).c,
      evidence:
        (db.prepare('SELECT COUNT(*) AS c FROM evidence').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_evidence').get() as { c: number }).c,
      complaints:
        (db.prepare('SELECT COUNT(*) AS c FROM complaints').get() as { c: number }).c +
        (db.prepare('SELECT COUNT(*) AS c FROM youtube_complaints').get() as { c: number }).c,
    };

    const platCats = db
      .prepare('SELECT category, COUNT(*) AS count, SUM(confidence) AS sum_conf FROM detections GROUP BY category')
      .all() as { category: string; count: number; sum_conf: number }[];
    const ytCats = db
      .prepare('SELECT ai_category AS category, COUNT(*) AS count, SUM(confidence) AS sum_conf FROM youtube_comments GROUP BY ai_category')
      .all() as { category: string; count: number; sum_conf: number }[];

    const catAgg = new Map<string, { count: number; sumConf: number }>();
    for (const row of [...platCats, ...ytCats]) {
      const prev = catAgg.get(row.category) || { count: 0, sumConf: 0 };
      catAgg.set(row.category, {
        count: prev.count + Number(row.count),
        sumConf: prev.sumConf + Number(row.sum_conf),
      });
    }
    const byCategory = Array.from(catAgg.entries()).map(([category, v]) => ({
      category,
      count: v.count,
      avg_confidence: v.count > 0 ? Number((v.sumConf / v.count).toFixed(4)) : 0,
    }));

    const platRev = db
      .prepare('SELECT review_status, COUNT(*) AS count FROM detections GROUP BY review_status')
      .all() as { review_status: string; count: number }[];
    const ytRev = db
      .prepare('SELECT review_status, COUNT(*) AS count FROM youtube_comments GROUP BY review_status')
      .all() as { review_status: string; count: number }[];
    const revMap = new Map<string, number>();
    for (const r of [...platRev, ...ytRev]) {
      revMap.set(r.review_status, (revMap.get(r.review_status) || 0) + Number(r.count));
    }
    const byReviewStatus = Array.from(revMap.entries()).map(([review_status, count]) => ({
      review_status,
      count,
    }));

    const platTime = db
      .prepare(
        `SELECT substr(detected_at, 1, 10) AS day,
                COUNT(*) AS total,
                SUM(CASE WHEN is_flagged = 1 THEN 1 ELSE 0 END) AS flagged
         FROM detections
         GROUP BY substr(detected_at, 1, 10)`
      )
      .all() as { day: string; total: number; flagged: number }[];
    const ytTime = db
      .prepare(
        `SELECT substr(collected_at, 1, 10) AS day,
                COUNT(*) AS total,
                SUM(CASE WHEN is_harmful = 1 THEN 1 ELSE 0 END) AS flagged
         FROM youtube_comments
         GROUP BY substr(collected_at, 1, 10)`
      )
      .all() as { day: string; total: number; flagged: number }[];
    const dayMap = new Map<string, { total: number; flagged: number }>();
    for (const t of [...platTime, ...ytTime]) {
      const prev = dayMap.get(t.day) || { total: 0, flagged: 0 };
      dayMap.set(t.day, {
        total: prev.total + Number(t.total),
        flagged: prev.flagged + Number(t.flagged || 0),
      });
    }
    const timeline = Array.from(dayMap.entries())
      .map(([day, v]) => ({ day, total: v.total, flagged: v.flagged }))
      .sort((a, b) => a.day.localeCompare(b.day));

    res.json({
      totals,
      byCategory,
      byReviewStatus,
      timeline,
      model_status: {
        bert_trained_weights_mounted: false,
        note: 'Offline BERT training scripts (DistilBERT + TF-IDF baseline) are included in CyberShield-AI/ai_model/. Live preview uses clearly labeled Demo Mode rather than fabricating benchmark scores.',
      },
    });
  });

  app.get('/api/profile/me', requireAuth, (req: AuthRequest, res) => {
    const user = db
      .prepare('SELECT id, username, display_name, role, bio, avatar_url, created_at FROM users WHERE id = ?')
      .get(req.auth!.userId);

    const posts = db
      .prepare('SELECT * FROM posts WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.auth!.userId);

    const comments = db
      .prepare(
        `SELECT c.*, p.title AS post_title, d.category, d.confidence, d.is_flagged, d.review_status, e.case_id
         FROM comments c
         JOIN posts p ON p.id = c.post_id
         LEFT JOIN detections d ON d.comment_id = c.id
         LEFT JOIN evidence e ON e.comment_id = c.id
         WHERE c.user_id = ?
         ORDER BY c.created_at DESC`
      )
      .all(req.auth!.userId);

    const complaints = db
      .prepare(
        `SELECT comp.*, e.category, e.comment_snapshot, e.sha256_hash, e.tx_hash
         FROM complaints comp
         JOIN evidence e ON e.id = comp.evidence_id
         WHERE comp.reporter_user_id = ?
         ORDER BY comp.created_at DESC`
      )
      .all(req.auth!.userId);

    res.json({ user, posts, comments, complaints });
  });

  // ---------------------------------------------------------------------------
  // YouTube Data API v3, Evidence & Complaint Pipeline
  // ---------------------------------------------------------------------------
  app.get('/api/youtube/status', (_req, res) => {
    const retentionDays = Math.max(1, Number(process.env.YOUTUBE_RETENTION_DAYS || 30));
    res.json({
      configured: isYouTubeConfigured(),
      endpoint: 'https://www.googleapis.com/youtube/v3/commentThreads',
      retention_days: retentionDays,
    });
  });

  app.post('/api/youtube/test-connection', async (req, res) => {
    try {
      const rawInput = sanitizeText(req.body?.video_input || req.body?.videoId || '', 300);
      const videoId = rawInput ? extractYouTubeVideoId(rawInput) : 'dQw4w9WgXcQ';
      if (rawInput && !videoId) {
        res.status(400).json({ error: 'Enter a valid YouTube video URL or 11-character video ID.' });
        return;
      }
      const result = await testYouTubeConnection(videoId || 'dQw4w9WgXcQ');
      res.json(result);
    } catch (err) {
      if (err instanceof YouTubeApiError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(502).json({ error: 'Failed to reach YouTube Data API v3.', code: 'NETWORK_ERROR' });
    }
  });

  app.post('/api/youtube/fetch', verifyTokenOptional, async (req: AuthRequest, res) => {
    try {
      const videoInput = sanitizeText(req.body?.video_input, 300);
      const pageToken = sanitizeText(req.body?.page_token, 300);
      const maxResults = Number(req.body?.max_results || 100);

      const videoId = extractYouTubeVideoId(videoInput);
      if (!videoId) {
        res.status(400).json({
          error: 'Invalid YouTube URL or Video ID. Paste a full youtube.com / youtu.be link or 11-character video ID.',
        });
        return;
      }

      const firstPage = await fetchYouTubeCommentThreads(
        videoId,
        pageToken || undefined,
        pageToken ? maxResults : 25,
        Boolean(pageToken)
      );
      const ytComments = firstPage.comments;
      const ytVideoId = firstPage.video_id;
      const ytVideoUrl = firstPage.video_url;
      const hasMoreBackgroundPages =
        !pageToken &&
        !firstPage.partial_warning &&
        (Boolean(firstPage.next_page_token) || Boolean(firstPage.has_more_replies));
      const initialStatus = firstPage.partial_warning
        ? 'partial'
        : hasMoreBackgroundPages
          ? 'processing'
          : 'completed';
      const pagesFetched = 1;
      const partialWarning = firstPage.partial_warning || null;

      const now = new Date().toISOString();
      const retentionDays = Math.max(1, Number(process.env.YOUTUBE_RETENTION_DAYS || 30));
      const retentionExpiresAt = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

      const scanInsert = db
        .prepare(
          `INSERT INTO youtube_scans (
             video_id, video_url, requested_by_user_id, total_fetched, flagged_count,
             pages_fetched, status, partial_warning, next_page_token, retention_expires_at, created_at
           ) VALUES (?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          ytVideoId,
          ytVideoUrl,
          req.auth?.userId ?? null,
          pagesFetched,
          initialStatus,
          partialWarning,
          firstPage.next_page_token,
          retentionExpiresAt,
          now
        );
      const scanId = Number(scanInsert.lastInsertRowid);

      await persistYouTubeCommentsPage(scanId, ytComments, req.auth);
      const counts = getScanCounts(scanId);

      db.prepare('UPDATE youtube_scans SET total_fetched = ?, flagged_count = ? WHERE id = ?').run(
        counts.total,
        counts.flagged,
        scanId
      );

      appendAuditLog(
        req.auth?.userId ?? null,
        req.auth?.username ?? 'soc_analyst',
        'YOUTUBE_COMMENTS_ANALYZED',
        'youtube_scan',
        ytVideoId,
        `Fetched ${counts.total} public comment(s) on initial batch for YouTube video ${ytVideoId}; flagged ${counts.flagged} harmful item(s).${
          hasMoreBackgroundPages ? ' Continuing full pagination in background.' : ''
        }`
      );

      if (hasMoreBackgroundPages) {
        void continueYouTubeScanInBackground(scanId, ytVideoId, undefined, req.auth);
      }

      const scan = db.prepare('SELECT * FROM youtube_scans WHERE id = ?').get(scanId);
      const comments = db
        .prepare(
          `SELECT
             yc.*,
             ye.case_id, ye.sha256_hash, ye.tx_hash, ye.block_number, ye.chain_mode,
             ycomp.complaint_id, ycomp.status AS complaint_status
           FROM youtube_comments yc
           LEFT JOIN youtube_evidence ye ON ye.youtube_comment_id = yc.youtube_comment_id
           LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id
           WHERE yc.scan_id = ?
           ORDER BY yc.is_harmful DESC, yc.id ASC`
        )
        .all(scanId);

      res.json({
        scan,
        comments,
        next_page_token: hasMoreBackgroundPages ? null : firstPage.next_page_token,
        pages_fetched: pagesFetched,
        partial_warning: partialWarning,
        is_processing: hasMoreBackgroundPages,
      });
    } catch (err) {
      if (err instanceof YouTubeApiError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      console.error('YouTube fetch error:', err);
      res.status(500).json({ error: 'Failed to analyze YouTube comments.' });
    }
  });

  app.get('/api/youtube/scans', (_req, res) => {
    const scans = db
      .prepare('SELECT * FROM youtube_scans ORDER BY created_at DESC, id DESC LIMIT 25')
      .all();
    res.json({ scans });
  });

  app.get('/api/youtube/scans/:scanId', (req, res) => {
    const scanId = Number(req.params.scanId);
    if (!Number.isInteger(scanId) || scanId <= 0) {
      res.status(400).json({ error: 'Invalid scan ID.' });
      return;
    }

    const scan = db.prepare('SELECT * FROM youtube_scans WHERE id = ?').get(scanId) as
      | { status?: string }
      | undefined;
    if (!scan) {
      res.status(404).json({ error: 'YouTube scan not found.' });
      return;
    }

    const comments = db
      .prepare(
        `SELECT
           yc.*,
           ye.case_id, ye.sha256_hash, ye.tx_hash, ye.block_number, ye.chain_mode,
           ycomp.complaint_id, ycomp.status AS complaint_status
         FROM youtube_comments yc
         LEFT JOIN youtube_evidence ye ON ye.youtube_comment_id = yc.youtube_comment_id
         LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id
         WHERE yc.scan_id = ?
         ORDER BY yc.is_harmful DESC, yc.id ASC`
      )
      .all(scanId);

    res.json({ scan, comments, is_processing: scan.status === 'processing' });
  });

  app.delete('/api/youtube/scans/:scanId', requireAuth, (req: AuthRequest, res) => {
    const scanId = Number(req.params.scanId);
    if (!Number.isInteger(scanId) || scanId <= 0) {
      res.status(400).json({ error: 'Invalid scan ID.' });
      return;
    }
    const scan = db
      .prepare('SELECT id, video_id, requested_by_user_id FROM youtube_scans WHERE id = ?')
      .get(scanId) as { id: number; video_id: string; requested_by_user_id: number | null } | undefined;

    if (!scan) {
      res.status(404).json({ error: 'YouTube scan not found.' });
      return;
    }
    if (
      req.auth!.role !== 'admin' &&
      scan.requested_by_user_id !== null &&
      scan.requested_by_user_id !== req.auth!.userId
    ) {
      res.status(403).json({ error: 'You do not have permission to purge this YouTube scan.' });
      return;
    }

    cancelledScanIds.add(scanId);
    db.prepare('DELETE FROM youtube_scans WHERE id = ?').run(scanId);
    appendAuditLog(
      req.auth!.userId,
      req.auth!.username,
      'YOUTUBE_SCAN_PURGED',
      'youtube_scan',
      String(scanId),
      `Purged collected YouTube scan #${scanId} (${scan.video_id}) under data retention controls.`
    );
    res.json({ ok: true, deleted_scan_id: scanId });
  });

  app.get('/api/youtube/evidence', (_req, res) => {
    const evidence = db
      .prepare(
        `SELECT
           ye.*,
           ycomp.complaint_id, ycomp.status AS complaint_status, ycomp.reason AS complaint_reason,
           ycomp.reviewer_notes
         FROM youtube_evidence ye
         LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id
         ORDER BY ye.created_at DESC, ye.id DESC`
      )
      .all();
    res.json({ evidence });
  });

  app.get('/api/youtube/evidence/:caseId', (req, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);
    const record = db
      .prepare(
        `SELECT
           ye.*,
           ycomp.complaint_id, ycomp.status AS complaint_status, ycomp.reason AS complaint_reason,
           ycomp.reviewer_notes
         FROM youtube_evidence ye
         LEFT JOIN youtube_complaints ycomp ON ycomp.case_id = ye.case_id
         WHERE ye.case_id = ?`
      )
      .get(caseId);

    if (!record) {
      res.status(404).json({ error: 'YouTube evidence case not found.' });
      return;
    }
    res.json({ evidence: record });
  });

  app.post('/api/youtube/evidence/:caseId/verify', async (req, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);
    const record = db
      .prepare(
        `SELECT ye.*, yc.complaint_id
         FROM youtube_evidence ye
         LEFT JOIN youtube_complaints yc ON yc.case_id = ye.case_id
         WHERE ye.case_id = ? OR yc.complaint_id = ?
         LIMIT 1`
      )
      .get(caseId, caseId) as
      | {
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
          sha256_hash: string;
          tx_hash: string | null;
          block_number: number | null;
          chain_mode: string;
          complaint_id: string | null;
        }
      | undefined;

    if (!record) {
      res.status(404).json({ error: 'YouTube evidence case not found.' });
      return;
    }

    const recomputed = buildYouTubeCanonicalEvidence({
      case_id: record.case_id,
      youtube_comment_id: record.youtube_comment_id,
      video_id: record.video_id,
      video_url: record.video_url,
      channel_display_name: record.channel_display_name,
      channel_id: record.channel_id,
      comment_text: record.comment_text,
      original_published_at: record.original_published_at,
      collected_at: record.collected_at,
      ai_category: record.ai_category,
      confidence: record.confidence,
      severity: record.severity,
    });

    const hashMatches = recomputed.sha256Hash === record.sha256_hash;

    if (!record.tx_hash || !record.block_number) {
      res.json({
        case_id: record.case_id,
        hash_matches: hashMatches,
        recomputed_hash: recomputed.sha256Hash,
        stored_hash: record.sha256_hash,
        canonical_payload: recomputed.canonicalPayload,
        blockchain_verified: false,
        on_chain_hash: '',
        on_chain_timestamp: null,
        registrar_address: 'Not anchored yet',
        chain_mode: record.chain_mode,
        tx_hash: '',
        block_number: 0,
        verified_at: new Date().toISOString(),
      });
      return;
    }

    const chainLookupId = record.complaint_id || record.case_id;
    const chainCheck = await verifyEvidenceOnChain(
      chainLookupId,
      recomputed.sha256Hash,
      record.tx_hash,
      record.block_number,
      record.chain_mode
    );

    res.json({
      case_id: record.case_id,
      complaint_id: record.complaint_id,
      hash_matches: hashMatches,
      recomputed_hash: recomputed.sha256Hash,
      stored_hash: record.sha256_hash,
      canonical_payload: recomputed.canonicalPayload,
      ...chainCheck,
      verified_at: new Date().toISOString(),
    });
  });

  app.get('/api/youtube/evidence/:caseId/json', verifyTokenOptional, (req: AuthRequest, res) => {
    const caseId = sanitizeText(req.params.caseId, 32);
    const record = db
      .prepare(
        `SELECT ye.*, yc.complaint_id, yc.status AS complaint_status, yc.reason AS complaint_reason
         FROM youtube_evidence ye
         LEFT JOIN youtube_complaints yc ON yc.case_id = ye.case_id
         WHERE ye.case_id = ?`
      )
      .get(caseId) as Record<string, unknown> | undefined;

    if (!record) {
      res.status(404).json({ error: 'YouTube evidence case not found.' });
      return;
    }

    appendAuditLog(
      req.auth?.userId ?? null,
      req.auth?.username ?? 'soc_analyst',
      'YOUTUBE_EVIDENCE_JSON_EXPORTED',
      'youtube_evidence',
      caseId,
      `Exported YouTube digital evidence JSON packet for ${caseId}.`
    );

    const payload = {
      schema: 'cybershield-youtube-evidence-v1',
      exported_at: new Date().toISOString(),
      case_id: record.case_id,
      youtube_video_id: record.video_id,
      youtube_video_url: record.video_url,
      youtube_comment_id: record.youtube_comment_id,
      channel_display_name: record.channel_display_name,
      channel_id: record.channel_id,
      comment_text: record.comment_text,
      original_published_timestamp: record.original_published_at,
      evidence_collection_timestamp: record.collected_at,
      ai_classification: record.ai_category,
      confidence_score: record.confidence,
      severity: record.severity,
      classification_reason: record.reason,
      sha256_evidence_hash: record.sha256_hash,
      canonical_payload: record.canonical_payload,
      blockchain_anchor: {
        tx_hash: record.tx_hash,
        block_number: record.block_number,
        chain_mode: record.chain_mode,
        complaint_id: record.complaint_id ?? null,
        complaint_status: record.complaint_status ?? null,
      },
      integrity_disclaimer:
        'This JSON record preserves publicly collected YouTube Data API v3 comment content and its locally computed SHA-256 hash. It is NOT independently verified by any third-party authority and does not trigger automatic reporting to YouTube or law enforcement.',
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="CyberShield_YouTube_${caseId}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.get('/api/youtube/evidence/:caseId/pdf', verifyTokenOptional, async (req: AuthRequest, res) => {
    try {
      const caseId = sanitizeText(req.params.caseId, 32);
      const record = db
        .prepare(
          `SELECT ye.*, yc.complaint_id, yc.status AS complaint_status
           FROM youtube_evidence ye
           LEFT JOIN youtube_complaints yc ON yc.case_id = ye.case_id
           WHERE ye.case_id = ?`
        )
        .get(caseId) as
        | {
            case_id: string;
            video_id: string;
            video_url: string;
            youtube_comment_id: string;
            channel_display_name: string;
            channel_id: string;
            comment_text: string;
            original_published_at: string;
            collected_at: string;
            ai_category: string;
            confidence: number;
            severity: string;
            reason: string;
            sha256_hash: string;
            tx_hash: string | null;
            block_number: number | null;
            chain_mode: string;
            complaint_id: string | null;
            complaint_status: string | null;
          }
        | undefined;

      if (!record) {
        res.status(404).json({ error: 'YouTube evidence case not found.' });
        return;
      }

      const pdfBuffer = await generateYouTubeEvidencePdfBuffer({
        caseId: record.case_id,
        generatedAt: new Date().toISOString(),
        videoId: record.video_id,
        videoUrl: record.video_url,
        youtubeCommentId: record.youtube_comment_id,
        channelDisplayName: record.channel_display_name,
        channelId: record.channel_id,
        commentText: record.comment_text,
        originalPublishedAt: record.original_published_at,
        collectedAt: record.collected_at,
        aiCategory: record.ai_category,
        confidence: record.confidence,
        severity: record.severity,
        reason: record.reason,
        sha256Hash: record.sha256_hash,
        txHash: record.tx_hash,
        blockNumber: record.block_number,
        chainMode: record.chain_mode,
        complaintId: record.complaint_id,
        complaintStatus: record.complaint_status,
      });

      appendAuditLog(
        req.auth?.userId ?? null,
        req.auth?.username ?? 'soc_analyst',
        'YOUTUBE_EVIDENCE_PDF_EXPORTED',
        'youtube_evidence',
        caseId,
        `Exported YouTube digital evidence PDF packet for ${caseId}.`
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="CyberShield_YouTube_${caseId}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('YouTube PDF generation failed:', err);
      res.status(500).json({ error: 'Failed to generate YouTube evidence PDF.' });
    }
  });

  app.get('/api/youtube/complaints', (_req, res) => {
    const complaints = db
      .prepare(
        `SELECT
           yc.*,
           u.username AS reporter_username,
           ye.video_id, ye.video_url, ye.youtube_comment_id, ye.channel_display_name,
           ye.channel_id, ye.comment_text, ye.original_published_at, ye.collected_at,
           ye.ai_category, ye.confidence, ye.severity, ye.sha256_hash
         FROM youtube_complaints yc
         JOIN users u ON u.id = yc.reporter_user_id
         JOIN youtube_evidence ye ON ye.id = yc.youtube_evidence_id
         ORDER BY yc.created_at DESC, yc.id DESC`
      )
      .all();
    res.json({ complaints });
  });

  app.post('/api/youtube/complaints', requireAuth, async (req: AuthRequest, res) => {
    try {
      const caseId = sanitizeText(req.body?.case_id, 32);
      const reason = sanitizeText(req.body?.reason, 500);

      if (!caseId) {
        res.status(400).json({ error: 'Valid YouTube evidence case_id is required.' });
        return;
      }
      if (!reason || reason.length < 8) {
        res.status(400).json({ error: 'Please provide a brief complaint description (at least 8 characters).' });
        return;
      }

      const ev = db.prepare('SELECT * FROM youtube_evidence WHERE case_id = ?').get(caseId) as
        | { id: number; case_id: string; sha256_hash: string; video_id: string }
        | undefined;

      if (!ev) {
        res.status(404).json({ error: 'YouTube evidence record not found.' });
        return;
      }

      const existing = db.prepare('SELECT complaint_id FROM youtube_complaints WHERE case_id = ?').get(caseId) as
        | { complaint_id: string }
        | undefined;
      if (existing) {
        res.status(409).json({
          error: `Complaint ${existing.complaint_id} already exists for evidence case ${caseId}.`,
        });
        return;
      }

      const complaintId = nextYouTubeComplaintId();
      const now = new Date().toISOString();
      // Only register SHA-256 hash + complaint ID + timestamp on-chain (never raw comment or PII)
      const chainReceipt = await registerEvidenceOnChain(complaintId, ev.sha256_hash);

      db.prepare(
        `UPDATE youtube_evidence
         SET tx_hash = ?, block_number = ?, chain_mode = ?
         WHERE id = ?`
      ).run(chainReceipt.tx_hash, chainReceipt.block_number, chainReceipt.chain_mode, ev.id);

      db.prepare(
        `INSERT INTO youtube_complaints (
           complaint_id, case_id, reporter_user_id, youtube_evidence_id, reason,
           status, reviewer_notes, tx_hash, block_number, chain_mode, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'Submitted', '', ?, ?, ?, ?, ?)`
      ).run(
        complaintId,
        ev.case_id,
        req.auth!.userId,
        ev.id,
        reason,
        chainReceipt.tx_hash,
        chainReceipt.block_number,
        chainReceipt.chain_mode,
        now,
        now
      );

      appendAuditLog(
        req.auth!.userId,
        req.auth!.username,
        'YOUTUBE_COMPLAINT_SUBMITTED',
        'youtube_complaint',
        complaintId,
        `Registered complaint ${complaintId} for ${ev.case_id} (YouTube ${ev.video_id}) with SHA-256 hash anchored on ${chainReceipt.chain_mode}.`
      );

      const complaint = db
        .prepare(
          `SELECT yc.*, u.username AS reporter_username, ye.video_id, ye.video_url,
                  ye.youtube_comment_id, ye.channel_display_name, ye.comment_text,
                  ye.ai_category, ye.confidence, ye.severity, ye.sha256_hash
           FROM youtube_complaints yc
           JOIN users u ON u.id = yc.reporter_user_id
           JOIN youtube_evidence ye ON ye.id = yc.youtube_evidence_id
           WHERE yc.complaint_id = ?`
        )
        .get(complaintId);

      res.status(201).json({ complaint });
    } catch (err) {
      console.error('YouTube complaint submission error:', err);
      res.status(500).json({ error: 'Failed to submit YouTube complaint.' });
    }
  });

  app.post('/api/youtube/complaints/:complaintId/status', requireAdmin, (req: AuthRequest, res) => {
    const complaintId = sanitizeText(req.params.complaintId, 32);
    const status = req.body?.status;
    const notes = sanitizeText(req.body?.reviewer_notes, 1000);
    const allowed = ['Submitted', 'Under Review', 'Verified', 'Resolved', 'Rejected'];

    if (!allowed.includes(status)) {
      res.status(400).json({ error: `Status must be one of: ${allowed.join(', ')}.` });
      return;
    }

    const row = db
      .prepare('SELECT id, complaint_id, case_id FROM youtube_complaints WHERE complaint_id = ?')
      .get(complaintId) as { id: number; complaint_id: string; case_id: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'YouTube complaint not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE youtube_complaints SET status = ?, reviewer_notes = ?, updated_at = ? WHERE id = ?`
    ).run(status, notes, now, row.id);

    appendAuditLog(
      req.auth!.userId,
      req.auth!.username,
      'YOUTUBE_COMPLAINT_STATUS_UPDATED',
      'youtube_complaint',
      complaintId,
      `SOC Administrator updated complaint ${complaintId} status to ${status}.${notes ? ` Notes: ${notes}` : ''}`
    );

    res.json({ ok: true, complaint_id: complaintId, status, reviewer_notes: notes, updated_at: now });
  });

  // ---------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Assets (Prod)
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CyberShield AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
