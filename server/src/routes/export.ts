import { Hono } from 'hono';
import { buildCsvString, buildCsvZipBuffer, buildXlsxBuffer } from '../exporter';
import type { GroupInput } from '../types';

export const exportRoutes = new Hono();

function safeFilename(title: string | undefined, fallback: string): string {
  const cleaned = (title ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

exportRoutes.post('/xlsx', async (c) => {
  try {
    const body = (await c.req.json()) as {
      title?: string;
      includeColors?: boolean;
      groups?: GroupInput[];
    };

    const groups = Array.isArray(body.groups) ? body.groups : [];
    if (groups.length === 0) {
      return c.json({ error: 'No groups provided for export.' }, 400);
    }

    const bytes = await buildXlsxBuffer(groups, {
      includeColors: Boolean(body.includeColors),
    });
    const filename = `${safeFilename(body.title, 'gradelens_export')}.xlsx`;

    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 500);
  }
});

exportRoutes.post('/csv', async (c) => {
  try {
    const body = (await c.req.json()) as {
      title?: string;
      groupId?: string;
      groups?: GroupInput[];
    };

    const groups = Array.isArray(body.groups) ? body.groups : [];
    if (groups.length === 0) {
      return c.json({ error: 'No groups provided for export.' }, 400);
    }

    if (body.groupId) {
      const target = groups.find((g) => g.id === body.groupId);
      if (!target) {
        return c.json({ error: 'Requested group not found.' }, 404);
      }
      const csv = buildCsvString(target);
      const filename = `${safeFilename(target.name, 'group')}.csv`;
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    }

    const zipBytes = await buildCsvZipBuffer(groups);
    const filename = `${safeFilename(body.title, 'gradelens_csv')}.zip`;
    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 500);
  }
});
