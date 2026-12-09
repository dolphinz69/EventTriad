import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import plan from '../api/plan';

const port = Number(process.env.PORT ?? '8080');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer from 1 to 65535.');
}

const dist = new URL('../dist/', import.meta.url);
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/api/plan') {
      await plan(req, res);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const asset = /^\/assets\/[a-z0-9_.-]+$/i.test(pathname);
    if (pathname !== '/' && !asset) {
      res.writeHead(404).end();
      return;
    }
    const file = new URL(asset ? pathname.slice(1) : 'index.html', dist);
    const metadata = await stat(file).catch(() => null);
    if (!metadata?.isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(file.pathname)] ?? 'application/octet-stream',
      'Content-Length': metadata.size,
      'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else await pipeline(createReadStream(file), res);
  } catch {
    if (res.headersSent) res.destroy();
    else res.writeHead(500).end();
  }
});

server.listen(port, '0.0.0.0', () => console.log('EventTriad listening on port ' + port));
