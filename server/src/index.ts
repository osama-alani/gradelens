import { existsSync } from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from 'hono/bun';
import { cors } from 'hono/cors';
import { exportRoutes } from './routes/export';
import { extractRoutes } from './routes/extract';

export const app = new Hono();

app.use('/api/*', cors());

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    runtime: 'bun',
    version: Bun.version,
    envKeys: {
      gemini: Boolean(Bun.env.GEMINI_API_KEY),
      openai: Boolean(Bun.env.OPENAI_API_KEY),
    },
  }),
);

app.route('/api/extract', extractRoutes);
app.route('/api/export', exportRoutes);

const clientDistPath = path.resolve(import.meta.dir, '../../client/dist');
if (existsSync(clientDistPath)) {
  app.use('/assets/*', async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  });
  app.use('/assets/*', serveStatic({ root: clientDistPath }));
  app.use('/*', async (c, next) => {
    await next();
    if (c.req.path === '/' || !c.req.path.includes('.')) {
      c.res.headers.set('Cache-Control', 'no-cache');
    }
  });
  app.use('/*', serveStatic({ root: clientDistPath }));
  app.get('*', serveStatic({ path: path.join(clientDistPath, 'index.html') }));
}

const port = Number(Bun.env.PORT ?? 3001);

if (import.meta.main) {
  console.log(`GradeLens API running at http://localhost:${port}`);
}

export default {
  port,
  idleTimeout: 180,
  maxRequestBodySize: 100 * 1024 * 1024,
  fetch: app.fetch,
};
