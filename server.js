import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3000
const DIST = path.join(__dirname, 'dist')
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data')
const DATA_FILE = path.join(DATA_DIR, 'state.json')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

async function ensureDataFile() {
  await mkdir(DATA_DIR, { recursive: true })
  if (!existsSync(DATA_FILE)) {
    await writeFile(DATA_FILE, JSON.stringify({}), 'utf-8')
  }
}

async function readState() {
  await ensureDataFile()
  try {
    const raw = await readFile(DATA_FILE, 'utf-8')
    return JSON.parse(raw || '{}')
  } catch {
    return {}
  }
}

async function writeState(next) {
  await ensureDataFile()
  const tmp = DATA_FILE + '.tmp'
  await writeFile(tmp, JSON.stringify(next), 'utf-8')
  await writeFile(DATA_FILE, JSON.stringify(next), 'utf-8')
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers })
  res.end(body)
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`)
  let pathname = decodeURIComponent(url.pathname)
  if (pathname === '/') pathname = '/index.html'
  let filePath = path.join(DIST, pathname)
  if (!filePath.startsWith(DIST)) return send(res, 403, 'Forbidden')

  try {
    let st = await stat(filePath)
    if (st.isDirectory()) filePath = path.join(filePath, 'index.html')
    const data = await readFile(filePath)
    const ext = path.extname(filePath).toLowerCase()
    const type = MIME[ext] || 'application/octet-stream'
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable'
    send(res, 200, data, { 'Content-Type': type, 'Cache-Control': cache })
  } catch {
    // SPA fallback
    try {
      const data = await readFile(path.join(DIST, 'index.html'))
      send(res, 200, data, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
    } catch {
      send(res, 404, 'Not found')
    }
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)

  if (url.pathname === '/api/health') {
    return send(res, 200, JSON.stringify({ ok: true }), { 'Content-Type': 'application/json' })
  }

  if (url.pathname === '/api/state' && req.method === 'GET') {
    const state = await readState()
    return send(res, 200, JSON.stringify(state), { 'Content-Type': 'application/json' })
  }

  if (url.pathname === '/api/state' && req.method === 'PUT') {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 5_000_000) return send(res, 413, 'Too large')
    }
    try {
      const next = JSON.parse(body || '{}')
      if (typeof next !== 'object' || next === null || Array.isArray(next)) {
        return send(res, 400, 'Invalid state')
      }
      await writeState(next)
      return send(res, 200, JSON.stringify({ ok: true }), { 'Content-Type': 'application/json' })
    } catch {
      return send(res, 400, 'Invalid JSON')
    }
  }

  if (url.pathname.startsWith('/api/')) {
    return send(res, 404, 'Not found')
  }

  return serveStatic(req, res)
})

await ensureDataFile()
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Daily Focus running on http://0.0.0.0:${PORT}`)
  console.log(`Data file: ${DATA_FILE}`)
})
