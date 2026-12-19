import { GoogleGenAI, Type } from '@google/genai';

export type BullyingCategory =
  | 'Non-bullying'
  | 'Insulting Language'
  | 'Harassment'
  | 'Threatening Language'
  | 'Hate-related Language';

export interface ClassificationResult {
  category: BullyingCategory;
  confidence: number;
  is_flagged: boolean;
  model_version: string;
  inference_mode: 'gemini-assisted-demo' | 'heuristic-demo';
  rationale: string;
}

const VALID_CATEGORIES: BullyingCategory[] = [
  'Non-bullying',
  'Insulting Language',
  'Harassment',
  'Threatening Language',
  'Hate-related Language',
];

const THREAT_TERMS = [
  'kill', 'hurt', 'beat', 'wreck', 'attack', 'destroy', 'wait outside',
  'regret', 'watch your back', 'hunt you', 'bomb', 'shoot', 'stab', 'harm',
  'come after you', 'break your', 'smash your',
];

const HATE_TERMS = [
  'subhuman', 'vermin', 'inferior', 'go back to', 'people like you belong',
  'scum', 'parasite', 'hate your kind', 'ban all', 'filth',
];

const HARASSMENT_TERMS = [
  'nobody wants you', 'everyone laughs at', 'drop out', 'leave this',
  'worthless', 'stalk', 'expose you', 'humiliate', 'keep mocking', 'shut up forever',
  'loser', 'pathetic', 'embarrassment', 'quit already',
];

const INSULT_TERMS = [
  'idiot', 'stupid', 'dumb', 'moron', 'trash', 'clown', 'fool',
  'incompetent', 'sloppy', 'ugly', 'freak', 'jerk', 'useless',
];

function escapeRegex(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasTermMatch(lowerText: string, terms: string[]): boolean {
  return terms.some((term) => new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lowerText));
}

function countTermMatches(lowerText: string, terms: string[]): number {
  return terms.reduce(
    (acc, term) => (new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lowerText) ? acc + 1 : acc),
    0
  );
}

function heuristicClassify(text: string): ClassificationResult {
  const lower = text.toLowerCase();

  const threatHits = countTermMatches(lower, THREAT_TERMS);
  const hateHits = countTermMatches(lower, HATE_TERMS);
  const harassmentHits = countTermMatches(lower, HARASSMENT_TERMS);
  const insultHits = countTermMatches(lower, INSULT_TERMS);

  if (threatHits > 0) {
    const confidence = Math.min(0.97, 0.82 + threatHits * 0.06);
    return {
      category: 'Threatening Language',
      confidence,
      is_flagged: true,
      model_version: 'cybershield-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
      rationale: 'Demo heuristic matched explicit intimidation or threat phrasing. Requires human SOC verification.',
    };
  }

  if (hateHits > 0) {
    const confidence = Math.min(0.96, 0.81 + hateHits * 0.06);
    return {
      category: 'Hate-related Language',
      confidence,
      is_flagged: true,
      model_version: 'cybershield-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
      rationale: 'Demo heuristic matched dehumanizing or group-targeted hate indicators. Requires human SOC verification.',
    };
  }

  if (harassmentHits > 0) {
    const confidence = Math.min(0.94, 0.78 + harassmentHits * 0.06);
    return {
      category: 'Harassment',
      confidence,
      is_flagged: true,
      model_version: 'cybershield-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
      rationale: 'Demo heuristic matched targeted exclusion or sustained harassment phrasing. Requires human SOC verification.',
    };
  }

  if (insultHits > 0) {
    const confidence = Math.min(0.89, 0.71 + insultHits * 0.05);
    return {
      category: 'Insulting Language',
      confidence,
      is_flagged: true,
      model_version: 'cybershield-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
      rationale: 'Demo heuristic matched derogatory or insulting vocabulary. Requires human SOC verification.',
    };
  }

  return {
    category: 'Non-bullying',
    confidence: 0.945,
    is_flagged: false,
    model_version: 'cybershield-demo-v1.0 (Heuristic Fallback)',
    inference_mode: 'heuristic-demo',
    rationale: 'No hostile, threatening, or harassing markers detected in demo classifier.',
  };
}

let geminiCooldownUntil = 0;

function activateGeminiCooldownIfRateLimited(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota exceeded')) {
    const match = msg.match(/retryDelay":"?(\d+)s/i) || msg.match(/retry in (\d+)/i);
    const delaySec = match ? Math.min(120, Math.max(15, Number(match[1]) + 2)) : 60;
    const wasCoolingDown = Date.now() < geminiCooldownUntil;
    geminiCooldownUntil = Date.now() + delaySec * 1000;
    if (!wasCoolingDown) {
      console.info(`Gemini API rate limit reached; cooling down for ${delaySec}s using local heuristic classifier.`);
    }
    return true;
  }
  return false;
}

export async function analyzeCommentText(text: string): Promise<ClassificationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '' || Date.now() < geminiCooldownUntil) {
    return heuristicClassify(text);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Classify the following simulated social media comment into exactly one of these 5 cyberbullying categories:
1. "Non-bullying"
2. "Insulting Language"
3. "Harassment"
4. "Threatening Language"
5. "Hate-related Language"

Remember: this is an academic moderation indicator for human review, not a legal determination. Provide a concise 1-sentence rationale without repeating slurs unnecessarily.

Comment: """${text.slice(0, 1500)}"""`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              enum: VALID_CATEGORIES,
            },
            confidence: {
              type: Type.NUMBER,
            },
            rationale: {
              type: Type.STRING,
            },
          },
          required: ['category', 'confidence', 'rationale'],
        },
        temperature: 0.1,
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      category?: string;
      confidence?: number;
      rationale?: string;
    };

    const category = VALID_CATEGORIES.includes(parsed.category as BullyingCategory)
      ? (parsed.category as BullyingCategory)
      : 'Non-bullying';
    const confidence =
      typeof parsed.confidence === 'number' && !Number.isNaN(parsed.confidence)
        ? Math.max(0.5, Math.min(0.99, parsed.confidence))
        : 0.85;

    return {
      category,
      confidence: Number(confidence.toFixed(4)),
      is_flagged: category !== 'Non-bullying',
      model_version: 'cybershield-gemini-demo (BERT Offline)',
      inference_mode: 'gemini-assisted-demo',
      rationale: parsed.rationale || 'Classified via server-side demo analyzer for human SOC review.',
    };
  } catch (err) {
    if (!activateGeminiCooldownIfRateLimited(err)) {
      console.warn('Gemini classification fallback triggered:', err instanceof Error ? err.message : 'unknown');
    }
    return heuristicClassify(text);
  }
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

export interface YouTubeClassificationResult {
  category: YouTubeBullyingCategory;
  confidence: number;
  severity: SeverityLevel;
  is_harmful: boolean;
  reason: string;
  model_version: string;
  inference_mode: 'gemini-assisted-demo' | 'heuristic-demo';
}

const YOUTUBE_CATEGORIES: YouTubeBullyingCategory[] = [
  'Normal',
  'Toxic',
  'Harassment',
  'Cyberbullying',
  'Threatening',
  'Hate Speech',
  'Insulting',
];

const SEVERITY_LEVELS: SeverityLevel[] = ['Low', 'Medium', 'High', 'Critical'];

function heuristicYouTubeClassify(text: string): YouTubeClassificationResult {
  const lower = text.toLowerCase();

  // Negative-sentiment-only guard: critique of content/audio/video quality without targeting a person
  const benignNegative =
    /\b(boring|disappointed|bad audio|poor quality|clickbait|waste of time|did not like|didn't like|overrated|too long)\b/.test(
      lower
    ) &&
    !/\b(you are|kill|hate you|idiot|stupid|loser|pathetic|die|worthless|ugly|subhuman)\b/.test(lower);

  if (benignNegative) {
    return {
      category: 'Normal',
      confidence: 0.91,
      severity: 'Low',
      is_harmful: false,
      reason: 'Expresses critical feedback or negative sentiment toward content without personal abuse or harassment.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (hasTermMatch(lower, THREAT_TERMS)) {
    return {
      category: 'Threatening',
      confidence: 0.93,
      severity: 'Critical',
      is_harmful: true,
      reason: 'Contains explicit threat or physical intimidation directed at an individual.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (hasTermMatch(lower, HATE_TERMS)) {
    return {
      category: 'Hate Speech',
      confidence: 0.91,
      severity: 'Critical',
      is_harmful: true,
      reason: 'Contains dehumanizing or identity-targeted hate indicators.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (/\b(kill yourself|kys|nobody likes you|everybody hates you|quit youtube|delete your channel|ugly freak)\b/.test(lower)) {
    return {
      category: 'Cyberbullying',
      confidence: 0.9,
      severity: 'High',
      is_harmful: true,
      reason: 'Targeted personal degradation or coordinated humiliation directed at the creator or commenter.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (hasTermMatch(lower, HARASSMENT_TERMS)) {
    return {
      category: 'Harassment',
      confidence: 0.87,
      severity: 'High',
      is_harmful: true,
      reason: 'Sustained personal targeting or exclusionary harassment indicators detected.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (hasTermMatch(lower, INSULT_TERMS)) {
    return {
      category: 'Insulting',
      confidence: 0.82,
      severity: 'Medium',
      is_harmful: true,
      reason: 'Contains direct personal insults or name-calling.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  if (/\b(shut up|trash|toxic|garbage human|clown show)\b/.test(lower)) {
    return {
      category: 'Toxic',
      confidence: 0.78,
      severity: 'Medium',
      is_harmful: true,
      reason: 'Contains hostile or toxic phrasing beyond constructive criticism.',
      model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
      inference_mode: 'heuristic-demo',
    };
  }

  return {
    category: 'Normal',
    confidence: 0.94,
    severity: 'Low',
    is_harmful: false,
    reason: 'No cyberbullying, harassment, threats, hate speech, or personal insults detected.',
    model_version: 'cybershield-yt-demo-v1.0 (Heuristic Fallback)',
    inference_mode: 'heuristic-demo',
  };
}

export async function analyzeYouTubeComment(text: string): Promise<YouTubeClassificationResult> {
  const results = await analyzeYouTubeCommentsBatch([text]);
  return results[0];
}

export async function analyzeYouTubeCommentsBatch(texts: string[]): Promise<YouTubeClassificationResult[]> {
  if (texts.length === 0) return [];

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '' || Date.now() < geminiCooldownUntil) {
    return texts.map((t) => heuristicYouTubeClassify(t));
  }

  const CHUNK_SIZE = 25;
  const results: YouTubeClassificationResult[] = new Array(texts.length);
  const ai = new GoogleGenAI({ apiKey });

  const chunkStarts: number[] = [];
  for (let start = 0; start < texts.length; start += CHUNK_SIZE) {
    chunkStarts.push(start);
  }

  const processChunk = async (start: number): Promise<void> => {
    const chunk = texts.slice(start, start + CHUNK_SIZE);

    if (Date.now() < geminiCooldownUntil) {
      for (let i = 0; i < chunk.length; i += 1) {
        results[start + i] = heuristicYouTubeClassify(chunk[i]);
      }
      return;
    }

    try {
      const numberedComments = chunk
        .map((t, idx) => `[${idx}] ${JSON.stringify(t.slice(0, 800))}`)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Classify each numbered public YouTube comment below into exactly ONE category:
- "Normal"
- "Toxic"
- "Harassment"
- "Cyberbullying"
- "Threatening"
- "Hate Speech"
- "Insulting"

Assign a severity level for each: "Low", "Medium", "High", or "Critical".

IMPORTANT RULE:
Do NOT classify a comment as Cyberbullying, Toxic, or Harassment based solely on negative sentiment or disagreement (e.g., "I didn't like this video", "the audio is bad", "boring explanation"). Only flag as harmful when there is directed personal abuse, humiliation, threats, hate speech, or targeted harassment.

Return one JSON object per comment with its exact "index" (0 to ${chunk.length - 1}), "category", "confidence" (0.50 to 0.99), "severity", and a concise 1-sentence "reason".

Comments:
${numberedComments}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                category: { type: Type.STRING, enum: YOUTUBE_CATEGORIES },
                confidence: { type: Type.NUMBER },
                severity: { type: Type.STRING, enum: SEVERITY_LEVELS },
                reason: { type: Type.STRING },
              },
              required: ['index', 'category', 'confidence', 'severity', 'reason'],
            },
          },
          temperature: 0.1,
        },
      });

      const parsedList = JSON.parse(response.text || '[]') as Array<{
        index?: number;
        category?: string;
        confidence?: number;
        severity?: string;
        reason?: string;
      }>;

      const byIdx = new Map<number, (typeof parsedList)[number]>();
      for (const item of Array.isArray(parsedList) ? parsedList : []) {
        if (typeof item.index === 'number') {
          byIdx.set(item.index, item);
        }
      }

      for (let i = 0; i < chunk.length; i += 1) {
        const parsed = byIdx.get(i);
        if (!parsed) {
          results[start + i] = heuristicYouTubeClassify(chunk[i]);
          continue;
        }
        const category = YOUTUBE_CATEGORIES.includes(parsed.category as YouTubeBullyingCategory)
          ? (parsed.category as YouTubeBullyingCategory)
          : 'Normal';
        const severity = SEVERITY_LEVELS.includes(parsed.severity as SeverityLevel)
          ? (parsed.severity as SeverityLevel)
          : category === 'Normal'
            ? 'Low'
            : 'Medium';
        const confidence =
          typeof parsed.confidence === 'number' && !Number.isNaN(parsed.confidence)
            ? Math.max(0.5, Math.min(0.99, parsed.confidence))
            : 0.85;

        results[start + i] = {
          category,
          confidence: Number(confidence.toFixed(4)),
          severity,
          is_harmful: category !== 'Normal',
          reason: parsed.reason || 'Classified for human SOC moderation review.',
          model_version: 'cybershield-yt-gemini-demo (BERT Offline)',
          inference_mode: 'gemini-assisted-demo',
        };
      }
    } catch (err) {
      if (!activateGeminiCooldownIfRateLimited(err)) {
        console.warn('Gemini YouTube batch classification fallback:', err instanceof Error ? err.message : 'unknown');
      }
      for (let i = 0; i < chunk.length; i += 1) {
        results[start + i] = heuristicYouTubeClassify(chunk[i]);
      }
    }
  };

  let cursor = 0;
  const workerCount = Math.min(3, chunkStarts.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = cursor;
        cursor += 1;
        if (idx >= chunkStarts.length) break;
        await processChunk(chunkStarts[idx]);
      }
    })
  );

  return results;
}
