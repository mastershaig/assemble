# Security

This repo was scanned with [Aikido](https://www.aikido.dev) during the Big Berlin Hack. Everything below was checked
and fixed in the code. There are no npm dependencies. The front-end libraries come from CDNs, pinned to exact versions
and loaded with Subresource Integrity.

## What was checked and fixed

| Area | What we did | Where |
|---|---|---|
| XSS (DOM sinks) | No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function` in the app. App-built SVG (manual pages) goes through `setSvg()`: the markup is parsed in an inert document, cleaned, then adopted. Text with bold parts is built as DOM nodes. Model text (part names, titles) is escaped before it goes into SVG markup. | `public/svg.js`, `public/assemble/` |
| Untrusted SVG from F13 | The sanitizer removes `script`, `foreignObject`, `iframe`, `embed`, `object`, `set`, any animation that targets `href` or `on*`, all `on*` handlers, and every link that is not a `#fragment` or an inline raster image. | `public/svg.js` (`cleanSvg`) |
| Content Security Policy | Pages: `default-src 'self'`. Inline scripts are allowed only by their SHA-256 hash, computed per page at serve time. `script-src` lists only the exact CDN package paths (three 0.160.0 and imagetracerjs 1.2.6, not all of jsDelivr). Also `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`. API, image and audio responses get `default-src 'none'`. | `lib/http.mjs` (`securityHeaders`) |
| Other headers | HSTS (2 years, subdomains), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (microphone only for this site), `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin` on every response. | `lib/http.mjs`, `server.mjs` |
| Supply chain | `integrity="sha384-…"` plus `crossorigin` on every CDN `<script>`. Import maps carry an `integrity` entry for every three.js module the pages load. Versions were checked against OSV: three 0.160.0 and imagetracerjs 1.2.6 have no known vulnerabilities. | `public/*.html` |
| SSRF | The server makes outbound requests only to fixed API hosts (F13, Gemini, Gradium, Tavily); no URL from a request is ever fetched. Source links that Tavily returns are shown only if they are `http(s)` URLs, open with `rel="noopener noreferrer"`, and sample photos are fetched only from same-origin `/samples/` paths. | `lib/f13.mjs`, `lib/gemini.mjs`, `lib/gradium.mjs`, `lib/research.mjs`, `public/assemble/result.js`, `public/assemble/composer.js` |
| Path traversal | Static files: the path is decoded and normalized, then resolved and checked to stay inside `public/`. Dotfiles and `_private` folders (such as `public/_eval/`) are refused, and so are unknown file types and non-GET methods. Every cache file name is a hash; example slugs must match `^[a-z0-9-]{2,40}$`. Covered by unit tests. | `lib/static.mjs`, `test/server.test.mjs` |
| Request bodies | Each route has a body limit: 256 KB by default, 4 MB on the image routes (`/api/vision/*`, `/api/manual/*`, `/api/f13/*`), 6 MB for recorded speech (`/api/voice/listen`). `Content-Length` is checked before the body is read. JSON is parsed safely: invalid JSON returns 400, and only a plain object is accepted. Every field is type-checked and length-checked. `/api/examples` (saving demo manuals) is off unless `ALLOW_EXAMPLE_SAVE=1` is set on a developer machine. | `lib/http.mjs`, `lib/routes.mjs` |
| Abuse / cost | Every API call needs the signed visitor session the page sets (HttpOnly, SameSite=Strict, 12 h) and must be same-origin. Limits per IP and per session: 120 calls a minute (`RATE_LIMIT`), 600 paid model calls an hour (`PAID_LIMIT`), plus one budget for the whole deployment (`PROVIDER_BUDGET` 5000/hour, `PROVIDER_PARALLEL` 48 at once). `X-Forwarded-For` counts only from a private-network proxy, last entry. Over a limit: `429`/`503`. | `lib/session.mjs`, `lib/http.mjs`, `server.mjs` |
| Error handling | Unexpected errors return a generic `Internal server error`. Details go only to the server log. | `lib/http.mjs` (`sendError`) |
| Secrets | All keys live in `.env`, which is git-ignored. `.env.example` has empty values. The full git history was checked for key patterns (AIza, sk-, tvly-, Bearer, ghp_, AKIA, private keys) and for the actual key values: none were found. | `.gitignore` |
| Runtime | Node 22+ is declared in `package.json` (`engines`). There are no npm dependencies, so there are no transitive CVEs. | `package.json` |

## Reduced attack surface

The repository started as a wider hackathon playground. Everything not used by Assemble was removed, together with
its API routes: the game studio and its AI-written game modules, ClickHouse scores, lesson and tactile-diagram generators,
the physics demos, and the patent-figure tool with its web-page and image proxy (the only code that fetched URLs). The API is now 12 routes under `/api/f13`, `/api/vision`, `/api/manual`, `/api/research`, `/api/voice`
and `/api/examples`, listed in `lib/routes.mjs`.

## Aikido scan: 0 issues

![Aikido security scan — 0 issues, 34 issues solved](aikido-clean.png)

## Aikido AI code analysis (2026-11-29)

All 9 open issues, fixed in code:

| Aikido issue | Fix | Commit |
|---|---|---|
| Uncontrolled resource consumption (high): disk via `/api/manuals`, answer cache, F13/TTS cache, example save | Every cache write goes through `storeFile` (per-folder file/byte/entry budgets, LRU eviction); manuals are shape- and size-checked (`manual-check.js`, body limit 4 MB); example catalog capped at 100 | `0cf3f9b`, `78ab4a8` |
| Uncontrolled resource consumption (low): victim-browser DoS from saved manuals, part art, images, catalog, game crash; collector buffering | Saved manuals re-checked on open; steps/pieces/part drawings bounded; type-safe name match; 40 MB / 100 MP image cap before decoding; showcase fan-out capped; collector bodies size-capped | `78ab4a8`, `f49c2fd`, `19956ab`, `b672099` |
| Missing authentication for critical function (provider-backed routes, voice) | Signed visitor session required on every API route, same-origin check, per-session quotas; example save only from the machine itself | `55e7f82` |
| Missing rate limiting (guide generation, aggregate Gemini budget, `X-Forwarded-For` bypass) | Hourly paid-call quota per IP and session, deployment-wide provider budget and concurrency cap, trusted-proxy-only forwarded address | `55e7f82` |
| Path traversal (`scripts/vendor-planner.mjs`) | realpath containment for reads under `src/` and writes under `public/vendor/planner/` | `041342b` |
| Insufficient verification of data authenticity (three.js addons) | SRI entries for `OrbitControls.js` and `RoundedBoxGeometry.js` in the import map; 3D pieces validated | `1f8a488` |
| Exposure of sensitive information (hold-to-talk) | A release during the pending microphone request cancels it; only an active hold is sent | `f3c0198` |
| Improper input validation (Tavily text in prompts; SVG CSS overlay) | Research quoted as untrusted reference text, never as notes; sanitizer drops `<style>`, `style`, outside `url()` | `0c87ed6`, `0f4644c` |
| XSS (malformed `partArt` escaping the SVG boundary) | `setSvg` adopts only SVG-namespace elements from an element allowlist | `0f4644c` |
| SSRF (`scripts/bench/collect.mjs`) | Host allowlist with re-checked redirects (`fetch-safe.mjs`) | `b672099` |

## Aikido results before this pass

The last scan was of an older commit. It showed 6 "document write method" XSS findings in `public/shatter.js` and
`public/dive.js`, which had already been fixed in later commits. Its 3 surface-monitoring findings (CSP, HSTS,
clickjacking) were for the domain `testavi.com`, which is not this app. The other findings were low-severity items
that Aikido had already ignored.
- Missing rate limiting (aggregate provider budget): every Gemini and F13 attempt, retries and fan-out included, now passes one shared per-process budget (lib/provider-budget.mjs: PROVIDER_CALLS per hour, PROVIDER_CALLS_PARALLEL at once); when spent, calls fail fast with 503 and are not retried.
- Uncontrolled resource consumption (image decoding): an image whose header gives no pixel count is only decoded when it is at most 4 MB.
- Aggregate provider budget, deployment-wide: the hourly count of Gemini and F13 attempts lives in a shared counter file in the mounted cache folder (lib/provider-budget.mjs), so every process and container of the deployment draws from the same PROVIDER_CALLS budget; concurrency is capped per process.
