export interface YouTubeFetchedComment {
  youtube_comment_id: string;
  parent_comment_id: string | null;
  video_id: string;
  video_url: string;
  author_display_name: string;
  author_channel_id: string;
  author_channel_url: string;
  comment_text: string;
  published_at: string;
}

export interface YouTubeFetchResponse {
  video_id: string;
  video_url: string;
  comments: YouTubeFetchedComment[];
  next_page_token: string | null;
  page_info: {
    total_results: number;
    results_per_page: number;
  };
}

export class YouTubeApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'YOUTUBE_API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const YOUTUBE_COMMENT_THREADS_URL = 'https://www.googleapis.com/youtube/v3/commentThreads';
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function getYouTubeApiKey(): string | null {
  const raw = process.env.YOUTUBE_API_KEY?.trim();
  if (!raw || raw === 'MY_YOUTUBE_API_KEY') return null;
  return raw;
}

export function isYouTubeConfigured(): boolean {
  return getYouTubeApiKey() !== null;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && VIDEO_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live')) {
        return VIDEO_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function mapYouTubeHttpError(status: number, body: any): YouTubeApiError {
  const reason = body?.error?.errors?.[0]?.reason || '';
  const apiMessage = body?.error?.message || 'YouTube Data API v3 request failed.';

  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return new YouTubeApiError(
      'YouTube Data API v3 daily quota limit has been exceeded. Please wait for quota reset.',
      429,
      'QUOTA_EXCEEDED'
    );
  }
  if (reason === 'commentsDisabled') {
    return new YouTubeApiError(
      'Comments are disabled on this YouTube video by the uploader.',
      403,
      'COMMENTS_DISABLED'
    );
  }
  if (reason === 'videoNotFound' || status === 404) {
    return new YouTubeApiError(
      'The specified YouTube video was not found or is private/unavailable.',
      404,
      'VIDEO_NOT_FOUND'
    );
  }
  if (reason === 'keyInvalid' || status === 400 && apiMessage.toLowerCase().includes('api key')) {
    return new YouTubeApiError(
      'The configured YOUTUBE_API_KEY was rejected by Google YouTube Data API v3.',
      401,
      'INVALID_API_KEY'
    );
  }

  return new YouTubeApiError(apiMessage, status >= 400 && status < 600 ? status : 502, reason || 'YOUTUBE_ERROR');
}

export async function testYouTubeConnection(sampleVideoId = 'dQw4w9WgXcQ'): Promise<{
  connected: boolean;
  endpoint: string;
  tested_video_id: string;
  sample_count: number;
}> {
  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    throw new YouTubeApiError(
      'YOUTUBE_API_KEY is not configured in server environment variables. Add YOUTUBE_API_KEY in Secrets to enable live YouTube Data API v3 access.',
      503,
      'NOT_CONFIGURED'
    );
  }

  const params = new URLSearchParams({
    part: 'snippet',
    videoId: sampleVideoId,
    maxResults: '1',
    key: apiKey,
  });

  const resp = await fetch(`${YOUTUBE_COMMENT_THREADS_URL}?${params.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw mapYouTubeHttpError(resp.status, data);
  }

  return {
    connected: true,
    endpoint: YOUTUBE_COMMENT_THREADS_URL,
    tested_video_id: sampleVideoId,
    sample_count: Array.isArray(data.items) ? data.items.length : 0,
  };
}

const YOUTUBE_COMMENTS_URL = 'https://www.googleapis.com/youtube/v3/comments';

export interface YouTubeFetchAllResponse {
  video_id: string;
  video_url: string;
  comments: YouTubeFetchedComment[];
  pages_fetched: number;
  partial_warning: string | null;
}

async function runWithConcurrency(
  tasks: Array<() => Promise<void>>,
  concurrency = 5
): Promise<void> {
  if (tasks.length === 0) return;
  let index = 0;
  const workerCount = Math.min(concurrency, tasks.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const current = index;
      index += 1;
      if (current >= tasks.length) break;
      await tasks[current]();
    }
  });
  await Promise.all(workers);
}

async function fetchRemainingRepliesForParent(
  apiKey: string,
  videoId: string,
  videoUrl: string,
  parentId: string
): Promise<YouTubeFetchedComment[]> {
  const replies: YouTubeFetchedComment[] = [];
  let replyPageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      part: 'snippet',
      parentId,
      maxResults: '100',
      textFormat: 'plainText',
      key: apiKey,
    });
    if (replyPageToken) {
      params.set('pageToken', replyPageToken);
    }
    const resp = await fetch(`${YOUTUBE_COMMENTS_URL}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw mapYouTubeHttpError(resp.status, data);
    }
    for (const reply of data.items || []) {
      const rSnippet = reply?.snippet;
      const replyId = reply?.id ? String(reply.id) : '';
      if (replyId && rSnippet?.textDisplay) {
        replies.push({
          youtube_comment_id: replyId,
          parent_comment_id: parentId,
          video_id: videoId,
          video_url: videoUrl,
          author_display_name: String(rSnippet.authorDisplayName || 'Unknown Channel'),
          author_channel_id: String(rSnippet.authorChannelId?.value || ''),
          author_channel_url: String(rSnippet.authorChannelUrl || ''),
          comment_text: String(rSnippet.textOriginal || rSnippet.textDisplay || '').slice(0, 3000),
          published_at: String(rSnippet.publishedAt || new Date().toISOString()),
        });
      }
    }
    replyPageToken = data.nextPageToken ? String(data.nextPageToken) : undefined;
  } while (replyPageToken);
  return replies;
}

export async function fetchYouTubeCommentThreads(
  videoId: string,
  pageToken?: string,
  maxResults = 100,
  includeAllReplies = true
): Promise<YouTubeFetchResponse & { partial_warning?: string | null; has_more_replies?: boolean }> {
  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    throw new YouTubeApiError(
      'YOUTUBE_API_KEY is not configured in server environment variables. Set YOUTUBE_API_KEY before fetching public comments.',
      503,
      'NOT_CONFIGURED'
    );
  }

  if (!VIDEO_ID_REGEX.test(videoId)) {
    throw new YouTubeApiError('Invalid YouTube video ID format.', 400, 'INVALID_VIDEO_ID');
  }

  const clampedMax = Math.max(1, Math.min(100, maxResults));
  const params = new URLSearchParams({
    part: 'snippet,replies',
    videoId,
    maxResults: String(clampedMax),
    textFormat: 'plainText',
    order: 'time',
    key: apiKey,
  });
  if (pageToken && pageToken.trim()) {
    params.set('pageToken', pageToken.trim());
  }

  const resp = await fetch(`${YOUTUBE_COMMENT_THREADS_URL}?${params.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw mapYouTubeHttpError(resp.status, data);
  }

  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const comments: YouTubeFetchedComment[] = [];
  const seenIds = new Set<string>();
  const parentsNeedingMoreReplies: string[] = [];
  let hasMoreReplies = false;

  for (const item of data.items || []) {
    const top = item?.snippet?.topLevelComment;
    const topSnippet = top?.snippet;
    const topId = top?.id ? String(top.id) : '';
    if (topId && !seenIds.has(topId) && topSnippet?.textDisplay) {
      seenIds.add(topId);
      comments.push({
        youtube_comment_id: topId,
        parent_comment_id: null,
        video_id: videoId,
        video_url: videoUrl,
        author_display_name: String(topSnippet.authorDisplayName || 'Unknown Channel'),
        author_channel_id: String(topSnippet.authorChannelId?.value || ''),
        author_channel_url: String(topSnippet.authorChannelUrl || ''),
        comment_text: String(topSnippet.textOriginal || topSnippet.textDisplay || '').slice(0, 3000),
        published_at: String(topSnippet.publishedAt || new Date().toISOString()),
      });
    }

    const inlineReplies = item?.replies?.comments || [];
    for (const reply of inlineReplies) {
      const rSnippet = reply?.snippet;
      const replyId = reply?.id ? String(reply.id) : '';
      if (replyId && !seenIds.has(replyId) && rSnippet?.textDisplay) {
        seenIds.add(replyId);
        comments.push({
          youtube_comment_id: replyId,
          parent_comment_id: String(rSnippet.parentId || topId),
          video_id: videoId,
          video_url: videoUrl,
          author_display_name: String(rSnippet.authorDisplayName || 'Unknown Channel'),
          author_channel_id: String(rSnippet.authorChannelId?.value || ''),
          author_channel_url: String(rSnippet.authorChannelUrl || ''),
          comment_text: String(rSnippet.textOriginal || rSnippet.textDisplay || '').slice(0, 3000),
          published_at: String(rSnippet.publishedAt || new Date().toISOString()),
        });
      }
    }

    const totalReplyCount = Number(item?.snippet?.totalReplyCount || 0);
    if (topId && totalReplyCount > inlineReplies.length) {
      hasMoreReplies = true;
      if (includeAllReplies) {
        parentsNeedingMoreReplies.push(topId);
      }
    }
  }

  let partialWarning: string | null = null;
  if (parentsNeedingMoreReplies.length > 0) {
    let quotaHitErr: YouTubeApiError | null = null;
    const replyBatches: YouTubeFetchedComment[][] = new Array(parentsNeedingMoreReplies.length);

    const tasks = parentsNeedingMoreReplies.map((parentId, idx) => async () => {
      if (quotaHitErr) return;
      try {
        replyBatches[idx] = await fetchRemainingRepliesForParent(apiKey, videoId, videoUrl, parentId);
      } catch (err) {
        if (err instanceof YouTubeApiError && err.code === 'QUOTA_EXCEEDED') {
          quotaHitErr = err;
        }
        // Non-quota per-thread errors do not abort the rest of the page
      }
    });

    await runWithConcurrency(tasks, 5);

    for (const batch of replyBatches) {
      if (!batch) continue;
      for (const reply of batch) {
        if (!seenIds.has(reply.youtube_comment_id)) {
          seenIds.add(reply.youtube_comment_id);
          comments.push(reply);
        }
      }
    }

    if (quotaHitErr) {
      partialWarning = `${(quotaHitErr as YouTubeApiError).message} Retrieved ${comments.length} comment(s) before quota limit.`;
    }
  }

  return {
    video_id: videoId,
    video_url: videoUrl,
    comments,
    next_page_token: data.nextPageToken ? String(data.nextPageToken) : null,
    partial_warning: partialWarning,
    has_more_replies: hasMoreReplies,
    page_info: {
      total_results: Number(data.pageInfo?.totalResults || comments.length),
      results_per_page: Number(data.pageInfo?.resultsPerPage || clampedMax),
    },
  };
}

export async function fetchAllYouTubeCommentThreads(
  videoId: string
): Promise<YouTubeFetchAllResponse> {
  const comments: YouTubeFetchedComment[] = [];
  const seenIds = new Set<string>();
  let pageToken: string | undefined;
  let pagesFetched = 0;
  let partialWarning: string | null = null;
  let videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  while (true) {
    let page: YouTubeFetchResponse & { partial_warning?: string | null };
    try {
      page = await fetchYouTubeCommentThreads(videoId, pageToken, 100, true);
    } catch (err) {
      if (pagesFetched > 0 && comments.length > 0 && err instanceof YouTubeApiError && err.code === 'QUOTA_EXCEEDED') {
        partialWarning = `${err.message} Processed ${comments.length} comments retrieved across ${pagesFetched} page(s) before quota limit.`;
        break;
      }
      throw err;
    }

    pagesFetched += 1;
    videoUrl = page.video_url;

    for (const comment of page.comments) {
      if (!seenIds.has(comment.youtube_comment_id)) {
        seenIds.add(comment.youtube_comment_id);
        comments.push(comment);
      }
    }

    if (page.partial_warning) {
      partialWarning = page.partial_warning;
      break;
    }

    if (!page.next_page_token) {
      break;
    }
    pageToken = page.next_page_token;
  }

  return {
    video_id: videoId,
    video_url: videoUrl,
    comments,
    pages_fetched: pagesFetched,
    partial_warning: partialWarning,
  };
}
