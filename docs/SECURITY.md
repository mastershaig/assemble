# Security

This repo was scanned with [Aikido](https://www.aikido.dev) during the Big Berlin Hack. Everything below was checked
and fixed in the code. There are no npm dependencies. The front-end libraries come from CDNs, pinned to exact versions
and loaded with Subresource Integrity.

## What was checked and fixed

| Area | What we did | Where |
|---|---|---|
| XSS (DOM sinks) | No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function` in the app. App-built SVG (manual pages, patent sheets, tactile sheets) goes through `setSvg()`: the markup is parsed in an inert document, cleaned, then adopted. Text with bold parts is built as DOM nodes. Model text (part names, titles) is escaped before it goes into SVG markup. | `public/rig.js`, `assemble.js`, `patent.js`, `touch.js`, `quake.js`, `smash.js` |
| Untrusted SVG from F13 | The sanitizer removes `script`, `foreignObject`, `iframe`, `embed`, `object`, `set`, any animation that targets `href` or `on*`, all `on*` handlers, and every link that is not a `#fragment` or an inline raster image. | `public/rig.js` (`cleanSvg`), `public/shatter.js` |
| Links from web search | Source and patent links are only used when they are `http(s)` (patent links must point to `https://patents.google.com/`). | `public/learn.js`, `public/patent.js` |
| Content Security Policy | Pages: `default-src 'self'`. Inline scripts are allowed only by their SHA-256 hash, computed per page at serve time. `script-src` lists only the exact CDN package paths (not all of jsDelivr). Also `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`. API, media and module responses get `default-src 'none'`. | `server.mjs` (`securityHeaders`) |
| Other headers | HSTS (2 years, subdomains), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (microphone only for this site), `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin` on every response. | `server.mjs` |
| Supply chain | `integrity="sha384-…"` plus `crossorigin` on every CDN `<script>`. Import maps carry an `integrity` entry for every three.js module the pages load. Versions were checked against OSV: three 0.160.0, matter-js 0.19.0, poly-decomp 0.3.0, imagetracerjs 1.2.6, d3-delaunay 6.0.4 and delaunator 5.0.0 have no known vulnerabilities. | `public/*.html` |
| SSRF | Prior-art pages are fetched only from `https://patents.google.com/patent/<number>`, and images only from `https://patentimages.storage.googleapis.com/…png/jpg`. Both use exact host checks with no port and no userinfo. Redirects are followed manually, and every hop must pass the same check. Images that the client sends to `/api/patent/compare` pass the same allowlist. The `/api/patimg` proxy sets the content type from the file extension and never copies the upstream one. | `lib/patent.mjs` |
| Path traversal | Static files: the path is decoded and normalized, then resolved and checked to stay inside `public/`. Dotfiles and `_private` folders (such as `public/_eval/`) are refused, and so are unknown file types and non-GET methods. Every cache file name is either a hash or an ID checked against `^[\w-]{6,20}$`. | `server.mjs`, `lib/*.mjs` |
| Request bodies | Each route has a body limit: 256 KB by default, larger only on the image and audio upload routes (6 MB at most). `Content-Length` is checked before the body is read. JSON is parsed safely: invalid JSON returns 400, and only a plain object is accepted. Fields are type-checked and length-checked, including `/api/generate`, `/api/dive`, `/api/voice`, `/api/edit`, `/api/morph`, `/api/grade` and `/api/replay`. `/api/save` can only overwrite a game that already exists. | `server.mjs` |
| Abuse / cost | In-memory rate limit per IP on every route that calls a paid AI API (120 requests per minute, `RATE_LIMIT` to change it). A client over the limit gets `429` with `Retry-After`. | `server.mjs` |
| Error handling | Unexpected errors return a generic `Internal server error`. Details go only to the server log. | `server.mjs` |
| Insecure randomness | Game and lesson IDs come from `crypto.randomBytes`. Client session IDs come from `crypto.randomUUID` / `getRandomValues`. `Math.random` is used only for gameplay. | `server.mjs`, `public/learn.js` |
| AI-written game code | Gemini-written modules are checked before they are saved. The check refuses network, storage, workers, `postMessage`, other windows, navigation, `eval`/`Function`/`.constructor`, string timers and script/iframe creation. Modules are served same-origin from `/gen/` with `script-src 'self'` only. | `lib/coder.mjs` |
| SQL injection | ClickHouse queries use server-side parameters (`{p:Array(String)}`), and inserts use `JSONEachRow`. | `lib/clickhouse.mjs` |
| Secrets | All keys live in `.env`, which is git-ignored. `.env.example` has empty values. The full git history was checked for key patterns (AIza, sk-, tvly-, Bearer, ghp_, AKIA, private keys) and for the actual key values: none were found. | `.gitignore` |
| Runtime | Node 22+ is declared in `package.json` (`engines`). There are no npm dependencies, so there are no transitive CVEs. | `package.json` |

## Aikido results before this pass

The last scan was of an older commit. It showed 6 "document write method" XSS findings in `public/shatter.js` and
`public/dive.js`, which had already been fixed in later commits. Its 3 surface-monitoring findings (CSP, HSTS,
clickjacking) were for the domain `testavi.com`, which is not this app. The other findings were low-severity items
that Aikido had already ignored.
