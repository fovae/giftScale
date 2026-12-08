import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { db, OutdatedDbError } from './db';
import { adminApi } from './routes/admin';
import { recipientApi } from './routes/recipient';

const app = new Hono();
const PORT = Number(process.env.PORT ?? 3001);
const DIST = join(import.meta.dirname, '..', 'dist');

app.use('*', secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"], imgSrc: ["'self'", 'https:', 'data:'], styleSrc: ["'self'", "'unsafe-inline'"],
    scriptSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"],
  },
  referrerPolicy: 'no-referrer', // secret recipient links must not leak via Referer
}));

// State-changing API calls must be JSON: blocks cross-site form posts (CSRF) on top of SameSite cookies.
app.use('/api/*', async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.header('content-type')?.includes('application/json')) {
    throw new HTTPException(415, { message: 'Ожидается JSON' });
  }
  await next();
});

app.route('/api/r', recipientApi);
app.route('/api/admin', adminApi);
app.all('/api/*', (c) => c.json({ error: 'Не найдено' }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (/UNIQUE constraint/.test(String(err))) return c.json({ error: 'Такая запись уже существует' }, 409);
  console.error(err);
  return c.json({ error: 'Внутренняя ошибка сервера' }, 500);
});

if (existsSync(DIST)) {
  app.use('/assets/*', serveStatic({ root: DIST }));
  app.use('/fonts/*', serveStatic({ root: DIST }));
  const index = readFileSync(join(DIST, 'index.html'), 'utf8');
  app.get('*', (c) => c.html(index));
}

try {
  db(); // open & seed on boot
} catch (e) {
  if (!(e instanceof OutdatedDbError)) throw e;
  console.error(`\n⚠ ${e.message}\n`);
  process.exit(1);
}
serve({ fetch: app.fetch, port: PORT, hostname: process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1') }, (info) => {
  console.log(`giftScale API → http://${info.address}:${info.port}`);
});
