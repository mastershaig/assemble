// Static files: only GET/HEAD, only known file types, never outside public/, never dotfiles or _private folders
// (public/_eval holds copyrighted benchmark data).
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { httpError, securityHeaders } from './http.mjs';
import { ensureSession } from './session.mjs';

export const PUBLIC_ROOT = join(import.meta.dirname, '..', 'public');
const PAGES = { '/': '/assemble.html', '/assemble': '/assemble.html', '/bench': '/bench.html' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json' };

// The file a URL path may serve, or null when it must not be served.
export function resolvePublicFile(urlPath, root = PUBLIC_ROOT) {
  if (urlPath.includes('\0')) return null;
  const rel = normalize('/' + (PAGES[urlPath] || urlPath)).replace(/\\/g, '/');
  const full = resolve(root, '.' + rel);
  const type = TYPES[extname(full).toLowerCase()];
  const isHidden = rel.split('/').some((s) => s.startsWith('.') || s.startsWith('_'));
  if (!full.startsWith(root + sep) || isHidden || !type) return null;
  return { full, type };
}

export async function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Method not allowed');
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch { throw httpError(400, 'Bad URL'); }
  const target = resolvePublicFile(urlPath);
  if (!target) throw httpError(404, 'Not found');
  const file = await readFile(target.full);
  const pageHeaders = target.type === 'text/html' ? securityHeaders(file.toString()) : {};
  if (target.type === 'text/html') ensureSession(req, res); // a signed session cookie for the page's API calls
  res.writeHead(200, { 'Content-Type': target.type, 'Cache-Control': 'no-cache', ...pageHeaders });
  res.end(req.method === 'HEAD' ? undefined : file);
}
