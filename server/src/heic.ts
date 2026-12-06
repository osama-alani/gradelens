import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface HeicConversionResult {
  base64: string;
  mimeType: 'image/jpeg';
}

async function runConverter(cmd: string[]): Promise<boolean> {
  try {
    const proc = Bun.spawn(cmd, { stdout: 'ignore', stderr: 'ignore' });
    const code = await proc.exited;
    return code === 0;
  } catch {
    return false;
  }
}

/**
 * Converts a HEIC/HEIF image buffer into a resized <=2000px JPEG base64 string
 * using native system tools (macOS `sips`, or `heif-convert` / `magick` on Linux).
 * Returns null if no converter is available or the input bytes are invalid.
 */
export async function convertHeicBufferToJpeg(
  bytes: Uint8Array,
): Promise<HeicConversionResult | null> {
  if (bytes.byteLength < 12) {
    return null;
  }

  const token = randomUUID();
  const inPath = path.join(os.tmpdir(), `gradelens-${token}.heic`);
  const outPath = path.join(os.tmpdir(), `gradelens-${token}.jpg`);

  try {
    await writeFile(inPath, bytes);

    const commands: string[][] = [
      ['sips', '-Z', '2000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', inPath, '--out', outPath],
      ['heif-convert', '-q', '85', inPath, outPath],
      ['magick', inPath, '-resize', '2000x2000>', '-quality', '85', outPath],
    ];

    for (const cmd of commands) {
      const ok = await runConverter(cmd);
      if (ok && existsSync(outPath)) {
        const jpegBytes = await readFile(outPath);
        if (jpegBytes.byteLength >= 4 && jpegBytes[0] === 0xff && jpegBytes[1] === 0xd8) {
          return {
            base64: jpegBytes.toString('base64'),
            mimeType: 'image/jpeg',
          };
        }
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    try {
      if (existsSync(inPath)) unlinkSync(inPath);
    } catch {
      // ignore cleanup errors
    }
    try {
      if (existsSync(outPath)) unlinkSync(outPath);
    } catch {
      // ignore cleanup errors
    }
  }
}
