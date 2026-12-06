import type { ExamExtraction, RosterExtractedRow, VisionProvider } from '../types';

export interface VisionCallOptions {
  provider: VisionProvider;
  model: string;
  apiKey: string;
}

const ROSTER_PROMPT = `You are extracting an academic attendance/grade roster photo.
Return strict JSON with this exact shape:
{
  "rows": [
    { "name": "Full Printed Student Name", "marginGrade": 73, "isHandwrittenAddition": false }
  ]
}

Rules:
- Preserve the EXACT top-to-bottom order of rows on the page.
- Extract the full student name accurately.
- "marginGrade": if there is a numeric grade written in the margin (for example in blue ink beside the row number or beside a handwritten name at the bottom), extract that integer/number; otherwise null.
- Ignore attendance signatures, dates, X/A absence marks, and cross-group attendance notes for students already listed elsewhere unless a grade is explicitly written beside a newly added handwritten name (set "isHandwrittenAddition": true for those).
- Return valid JSON only.`;

const EXAM_COVER_PROMPT = `You are reading a university exam cover page photo to record the student's grade.
Return strict JSON with this exact shape:
{
  "studentName": "Handwritten Name",
  "group": "A" | "B" | "C" | "D" | null,
  "numericMark": 65,
  "writtenMarkText": "sixty five",
  "writtenMarkNumber": 65,
  "confidence": "high" | "medium" | "low",
  "notes": null
}

Rules:
- Read the handwritten "Name" field carefully.
- Read the "Group" checkbox (A, B, C, or D). If no box is marked or it is unclear, return null.
- Read BOTH the numeric "Mark" box ("numericMark") AND the handwritten "Written mark" words ("writtenMarkText", converted to an integer in "writtenMarkNumber").
- If numericMark and writtenMarkNumber seem to disagree or handwriting is ambiguous, set "confidence": "medium" or "low" and briefly explain in "notes".
- Return valid JSON only.`;

function stripBase64Prefix(base64: string): string {
  const idx = base64.indexOf(',');
  return idx !== -1 ? base64.slice(idx + 1) : base64;
}

function parseJsonResponse<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function isHardQuotaExhausted(errBody: string): boolean {
  const lower = errBody.toLowerCase();
  return (
    lower.includes('limit: 0') ||
    lower.includes('perday') ||
    lower.includes('daily') ||
    lower.includes('insufficient_quota') ||
    lower.includes('billing')
  );
}

function parseRetryDelayMs(res: Response, errBody: string, attempt: number): number {
  const headerVal = res.headers.get('retry-after');
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(10_000, Math.ceil(secs * 1000));
    }
  }
  const bodyMatch = errBody.match(/retry in (\d+(?:\.\d+)?)s/i);
  if (bodyMatch) {
    return Math.min(10_000, Math.ceil(Number(bodyMatch[1]) * 1000));
  }
  return Math.min(10_000, 1500 * Math.pow(2, attempt));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  providerLabel: string,
): Promise<Response> {
  const maxRetries = 3;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, init);
    if (res.ok) return res;

    const errBody = await res.text().catch(() => '');
    const retryableStatus = res.status === 429 || res.status === 503;

    if (retryableStatus && attempt < maxRetries && !isHardQuotaExhausted(errBody)) {
      const waitMs = parseRetryDelayMs(res, errBody, attempt);
      await Bun.sleep(waitMs);
      continue;
    }

    throw new Error(`${providerLabel} API ${res.status}: ${errBody.slice(0, 260)}`);
  }

  throw new Error(`${providerLabel} API request failed after retries`);
}

async function callGeminiVision(
  prompt: string,
  base64: string,
  mimeType: string,
  model: string,
  apiKey: string,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: stripBase64Prefix(base64),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
    },
    'Gemini',
  );

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini returned an empty response');
  }
  return text;
}

async function callOpenAIVision(
  prompt: string,
  base64: string,
  mimeType: string,
  model: string,
  apiKey: string,
): Promise<string> {
  const cleanData = stripBase64Prefix(base64);
  const dataUrl = `data:${mimeType || 'image/jpeg'};base64,${cleanData}`;

  const res = await fetchWithRetry(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
            ],
          },
        ],
      }),
    },
    'OpenAI',
  );

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('OpenAI returned an empty response');
  }
  return text;
}

async function runVisionPrompt<T>(
  prompt: string,
  base64: string,
  mimeType: string,
  options: VisionCallOptions,
): Promise<T> {
  const raw =
    options.provider === 'openai'
      ? await callOpenAIVision(prompt, base64, mimeType, options.model, options.apiKey)
      : await callGeminiVision(prompt, base64, mimeType, options.model, options.apiKey);

  return parseJsonResponse<T>(raw);
}

function toFiniteGrade(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function extractRosterPage(
  base64: string,
  mimeType: string,
  options: VisionCallOptions,
): Promise<RosterExtractedRow[]> {
  const parsed = await runVisionPrompt<{ rows?: Array<Record<string, unknown>> }>(
    ROSTER_PROMPT,
    base64,
    mimeType,
    options,
  );

  if (!Array.isArray(parsed.rows)) {
    return [];
  }

  return parsed.rows
    .map((row) => ({
      name: typeof row.name === 'string' ? row.name.trim() : '',
      marginGrade: toFiniteGrade(row.marginGrade),
      isHandwrittenAddition: Boolean(row.isHandwrittenAddition),
    }))
    .filter((r) => r.name.length > 0);
}

export async function extractExamCover(
  base64: string,
  mimeType: string,
  options: VisionCallOptions,
): Promise<ExamExtraction> {
  const parsed = await runVisionPrompt<Record<string, unknown>>(
    EXAM_COVER_PROMPT,
    base64,
    mimeType,
    options,
  );

  const numericMark = toFiniteGrade(parsed.numericMark);
  const writtenMarkNumber = toFiniteGrade(parsed.writtenMarkNumber);
  const markMismatch =
    numericMark !== null && writtenMarkNumber !== null && numericMark !== writtenMarkNumber;

  const rawConfidence = parsed.confidence;
  const confidence: ExamExtraction['confidence'] =
    rawConfidence === 'high' || rawConfidence === 'medium' || rawConfidence === 'low'
      ? rawConfidence
      : markMismatch
        ? 'medium'
        : 'high';

  const groupRaw = typeof parsed.group === 'string' ? parsed.group.trim().toUpperCase() : null;
  const group = groupRaw && /^[A-Z0-9]+$/.test(groupRaw) ? groupRaw : null;

  return {
    studentName: typeof parsed.studentName === 'string' ? parsed.studentName.trim() : '',
    group,
    numericMark,
    writtenMarkText:
      typeof parsed.writtenMarkText === 'string' ? parsed.writtenMarkText.trim() : null,
    writtenMarkNumber,
    markMismatch,
    confidence: markMismatch && confidence === 'high' ? 'medium' : confidence,
    notes: typeof parsed.notes === 'string' && parsed.notes.trim() ? parsed.notes.trim() : null,
  };
}
