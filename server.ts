// Zero-dependency production static server for dist/ with SPA fallback.
// Usage: node server.ts  (PORT / HOST env overrides)
// Node >= 23 runs TypeScript directly via type stripping.

import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'dist')
const PORT = Number(process.env.PORT || 4173)
const HOST = process.env.HOST || '0.0.0.0'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = decodeURIComponent(url.pathname)

    // Resolve safely inside dist/ (no traversal).
    let filePath = normalize(join(ROOT, pathname))
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end('Forbidden')
      return
    }

    let fileStat = await stat(filePath).catch(() => null)
    if (fileStat?.isDirectory()) {
      filePath = join(filePath, 'index.html')
      fileStat = await stat(filePath).catch(() => null)
    }

    if (!fileStat) {
      // SPA fallback: serve the app shell for unknown non-asset routes.
      if (!extname(pathname) || pathname === '/') {
        filePath = join(ROOT, 'index.html')
        fileStat = await stat(filePath)
      } else {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
        return
      }
    }

    const body = await readFile(filePath)
    const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
    const isHashedAsset = filePath.includes(join(ROOT, 'assets'))
    res.writeHead(200, {
      'content-type': type,
      'cache-control': isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
      'x-content-type-options': 'nosniff',
    })
    res.end(body)
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain' }).end('Server error')
  }
})

server.listen(PORT, HOST, () => {
  console.log(`NEON TETRIS ULTRA serving ${ROOT}`)
  console.log(`  → http://localhost:${PORT}`)
  console.log(`  → bound to ${HOST}:${PORT} (reachable on your tailnet)`)
})