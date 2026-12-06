/**
 * Formats any thrown value (Error, plain library rejection object like `{ code, message }`,
 * string, etc.) into a human-readable string so the UI never displays "[object Object]".
 */
export function formatError(err: unknown): string {
  if (err instanceof Error) {
    return err.message || 'Unknown error';
  }
  if (typeof err === 'string') {
    return err.trim() || 'Unknown error';
  }
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const msg =
      typeof obj.message === 'string'
        ? obj.message
        : typeof obj.error === 'string'
          ? obj.error
          : null;
    const code =
      typeof obj.code === 'string' || typeof obj.code === 'number' ? String(obj.code) : null;

    if (msg && code) return `${msg} (code: ${code})`;
    if (msg) return msg;

    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // ignore circular reference
    }
  }
  return 'An unexpected error occurred.';
}
