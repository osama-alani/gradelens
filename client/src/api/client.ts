import type {
  ApiSettings,
  BatchItemResult,
  CompressedImage,
  GroupSheet,
  RosterPageResult,
} from '../types';

function serializeGroups(groups: GroupSheet[]) {
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    students: g.students.map((s) => ({
      id: s.id,
      name: s.name,
      grade: s.grade,
      originalIndex: s.originalIndex,
      batchId: s.batchId,
      batchColor: s.batchColor,
      batchOrder: s.batchOrder,
      isAdded: s.isAdded,
    })),
  }));
}

async function parseJsonSafe<T>(res: Response, fallbackMessage: string): Promise<T> {
  const text = await res.text().catch(() => '');
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : text.trim().slice(0, 220) || `${fallbackMessage} (HTTP ${res.status})`;
    throw new Error(errMsg);
  }
  if (parsed === null) {
    throw new Error(`${fallbackMessage}: invalid server response`);
  }
  return parsed as T;
}

export async function apiHealth(): Promise<{
  ok: boolean;
  envKeys: { gemini: boolean; openai: boolean };
}> {
  const res = await fetch('/api/health');
  return parseJsonSafe(res, 'API health check failed');
}

export async function convertHeicOnServer(
  base64: string,
): Promise<{ converted: boolean; base64?: string; mimeType?: 'image/jpeg' }> {
  const res = await fetch('/api/extract/convert-heic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64 }),
  });
  if (!res.ok) {
    return { converted: false };
  }
  return res.json();
}

export async function extractRosterPhotos(
  images: CompressedImage[],
  settings: ApiSettings,
): Promise<RosterPageResult[]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers['x-api-key'] = settings.apiKey.trim();

  const res = await fetch('/api/extract/roster', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: settings.provider,
      model: settings.model,
      concurrency: settings.concurrency,
      images: images.map(({ id, filename, mimeType, base64 }) => ({
        id,
        filename,
        mimeType,
        base64,
      })),
    }),
  });

  const data = await parseJsonSafe<{ pages?: RosterPageResult[] }>(
    res,
    'Roster extraction failed',
  );
  return data.pages ?? [];
}

export async function extractExamBatch(
  images: CompressedImage[],
  groups: GroupSheet[],
  settings: ApiSettings,
): Promise<BatchItemResult[]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers['x-api-key'] = settings.apiKey.trim();

  const res = await fetch('/api/extract/batch', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: settings.provider,
      model: settings.model,
      concurrency: settings.concurrency,
      images: images.map(({ id, filename, mimeType, base64 }) => ({
        id,
        filename,
        mimeType,
        base64,
      })),
      groups: serializeGroups(groups),
    }),
  });

  const data = await parseJsonSafe<{ results?: BatchItemResult[] }>(
    res,
    'Batch extraction failed',
  );
  return data.results ?? [];
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadXlsx(
  title: string,
  groups: GroupSheet[],
  includeColors: boolean,
): Promise<void> {
  const res = await fetch('/api/export/xlsx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      includeColors,
      groups: serializeGroups(groups),
    }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to generate Excel file');
  }

  const blob = await res.blob();
  const safe = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'GradeLens_Grades';
  triggerDownload(blob, `${safe}.xlsx`);
}

export async function downloadCsv(
  title: string,
  groups: GroupSheet[],
  groupId?: string,
): Promise<void> {
  const res = await fetch('/api/export/csv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      groupId,
      groups: serializeGroups(groups),
    }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to generate CSV export');
  }

  const blob = await res.blob();
  if (groupId) {
    const g = groups.find((item) => item.id === groupId);
    const safe = (g?.name ?? 'group').replace(/[^a-zA-Z0-9_-]+/g, '_');
    triggerDownload(blob, `${safe}.csv`);
  } else {
    const safe = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'GradeLens_CSV';
    triggerDownload(blob, `${safe}_csv.zip`);
  }
}
