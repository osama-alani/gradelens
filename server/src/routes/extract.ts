import { Hono } from 'hono';
import { convertHeicBufferToJpeg } from '../heic';
import { matchStudent } from '../matcher';
import { runWithConcurrency } from '../pool';
import { extractExamCover, extractRosterPage, type VisionCallOptions } from '../providers/vision';
import type {
  BatchItemResult,
  GroupInput,
  ImagePayload,
  RosterPageResult,
  VisionProvider,
} from '../types';

export const extractRoutes = new Hono();

function resolveVisionOptions(
  reqProvider: unknown,
  reqModel: unknown,
  headerApiKey: string | undefined,
): VisionCallOptions {
  const provider: VisionProvider = reqProvider === 'openai' ? 'openai' : 'gemini';
  const defaultModel = provider === 'openai' ? 'gpt-4o-mini' : 'gemini-3.5-flash-lite';
  const model =
    typeof reqModel === 'string' && reqModel.trim().length > 0 ? reqModel.trim() : defaultModel;

  const envKey =
    provider === 'openai' ? Bun.env.OPENAI_API_KEY : Bun.env.GEMINI_API_KEY;
  const apiKey = (headerApiKey?.trim() || envKey?.trim() || '').trim();

  if (!apiKey) {
    throw new Error(
      `Missing ${provider === 'openai' ? 'OpenAI' : 'Gemini'} API key. Add your key in Settings or .env.`,
    );
  }

  return { provider, model, apiKey };
}

extractRoutes.post('/convert-heic', async (c) => {
  try {
    const body = (await c.req.json()) as { base64?: string };
    const raw = typeof body.base64 === 'string' ? body.base64.trim() : '';
    if (!raw) {
      return c.json({ error: 'No image data provided.' }, 400);
    }

    const idx = raw.indexOf(',');
    const cleanBase64 = idx !== -1 ? raw.slice(idx + 1) : raw;
    const bytes = Uint8Array.from(Buffer.from(cleanBase64, 'base64'));
    const result = await convertHeicBufferToJpeg(bytes);

    if (!result) {
      return c.json({ converted: false });
    }

    return c.json({
      converted: true,
      base64: result.base64,
      mimeType: result.mimeType,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 400);
  }
});

extractRoutes.post('/roster', async (c) => {
  try {
    const body = (await c.req.json()) as {
      provider?: VisionProvider;
      model?: string;
      concurrency?: number;
      images?: ImagePayload[];
    };

    const images = Array.isArray(body.images) ? body.images : [];
    if (images.length === 0) {
      return c.json({ error: 'No images provided.' }, 400);
    }

    const options = resolveVisionOptions(body.provider, body.model, c.req.header('x-api-key'));
    const concurrency = Math.max(1, Math.min(8, Number(body.concurrency) || 5));

    const outcomes = await runWithConcurrency(images, concurrency, async (img) => {
      const rows = await extractRosterPage(img.base64, img.mimeType, options);
      return {
        imageId: img.id,
        filename: img.filename,
        rows,
      } satisfies RosterPageResult;
    });

    const pages: RosterPageResult[] = outcomes.map((out, idx) =>
      out.status === 'fulfilled' && out.value
        ? out.value
        : {
            imageId: images[idx].id,
            filename: images[idx].filename,
            rows: [],
            error: out.error ?? 'Unknown extraction error',
          },
    );

    return c.json({ pages });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 400);
  }
});

extractRoutes.post('/batch', async (c) => {
  try {
    const body = (await c.req.json()) as {
      provider?: VisionProvider;
      model?: string;
      concurrency?: number;
      images?: ImagePayload[];
      groups?: GroupInput[];
    };

    const images = Array.isArray(body.images) ? body.images : [];
    const groups = Array.isArray(body.groups) ? body.groups : [];
    if (images.length === 0) {
      return c.json({ error: 'No exam images provided.' }, 400);
    }

    const options = resolveVisionOptions(body.provider, body.model, c.req.header('x-api-key'));
    const concurrency = Math.max(1, Math.min(8, Number(body.concurrency) || 5));

    const outcomes = await runWithConcurrency(images, concurrency, async (img) => {
      const start = performance.now();
      const extraction = await extractExamCover(img.base64, img.mimeType, options);
      const match = matchStudent(extraction.studentName, extraction.group, groups);
      const durationMs = Math.round(performance.now() - start);
      return {
        imageId: img.id,
        filename: img.filename,
        durationMs,
        extraction,
        match,
      } satisfies BatchItemResult;
    });

    const results: BatchItemResult[] = outcomes.map((out, idx) =>
      out.status === 'fulfilled' && out.value
        ? out.value
        : {
            imageId: images[idx].id,
            filename: images[idx].filename,
            durationMs: 0,
            error: out.error ?? 'Unknown extraction error',
          },
    );

    return c.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 400);
  }
});
