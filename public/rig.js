// Auto-rigging: F13 names every part of a drawing, so we can animate it.
// Legs and arms swing, wheels spin, wings flap, tails wag, flames flicker — rendered into a sprite sheet.

const MOTIONS = [
  ['spin', /\b(wheel|tire|tyre|rim|propeller|rotor|fan|gear|cog|brush|spinner|turbine)s?\b/i],
  ['walk', /\b(leg|foot|feet|paw|hoof|hooves|arm|hand|claw|shoe|boot|flipper)s?\b/i],
  ['flap', /\b(wing|fin|sail|ear)s?\b/i],
  ['wag', /\b(tail|antenna|frill|flag|scarf|hair|mane|tentacle|tongue|leaf|leaves|whisker|feather|tassel)s?\b/i],
  ['flicker', /\b(flame|fire|exhaust|jet|thrust|spark|glow)s?\b/i],
];

// Espresso names parts in two ways: data-part="x" (diagrams) or <g id="component-N"> with a <!--name--> comment (drawings).
function partName(el) {
  const dp = el.getAttribute?.('data-part');
  if (dp) return dp.replace(/[-_]+/g, ' ');
  if (/^component-\d+$/.test(el.getAttribute?.('id') || '')) {
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_COMMENT);
    const c = w.nextNode();
    return c ? c.nodeValue.trim() : null;
  }
  return null;
}

// Strip everything executable from a parsed SVG: scripts, embedded documents, event handlers, animations that could
// rewrite links, and any link that is not a local #fragment or an inline raster image.
export function cleanSvg(root) {
  for (const bad of root.querySelectorAll('script, foreignObject, iframe, embed, object, handler, listener, set')) bad.remove();
  for (const a of root.querySelectorAll('animate, animateMotion, animateTransform')) if (/href|^on/i.test(a.getAttribute('attributeName') || '')) a.remove();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else if (/href$/i.test(a.name) && !/^\s*(#|data:image\/(png|jpe?g|gif|webp);)/i.test(a.value)) el.removeAttribute(a.name);
    }
  }
  return root;
}
export function parseSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('Not an SVG');
  cleanSvg(root);
  for (const t of root.querySelectorAll('title, desc')) t.remove();
  return document.importNode(root, true);
}
// Put SVG markup built by the app (manual pages, patent sheets, tactile sheets) into an element without innerHTML:
// parsed as XML in an inert document, cleaned, then adopted. Falls back to the HTML parser if the markup is not well-formed XML.
export function setSvg(host, markup) {
  let doc = new DOMParser().parseFromString(String(markup), 'image/svg+xml');
  let nodes = doc.querySelector('parsererror') ? null : [doc.documentElement];
  if (!nodes) { doc = new DOMParser().parseFromString(`<body>${markup}</body>`, 'text/html'); nodes = [...doc.body.children]; }
  nodes.forEach(cleanSvg);
  host.replaceChildren(...nodes.map((n) => document.importNode(n, true)));
}

const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

/**
 * Returns { sheet: dataURL, frames, fw, fh, parts: [{name, motion}], motion: 'walk'|'spin'|... }
 */
export async function rig(svgText, { frames = 8, height = 300 } = {}) {
  const svg = parseSvg(svgText);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:600px;height:600px;visibility:hidden';
  svg.setAttribute('width', 600); svg.setAttribute('height', 600);
  host.append(svg);
  document.body.append(host);
  try {
    // Crop to what is actually drawn, with room for swinging parts.
    const all = svg.getBBox();
    const pad = Math.max(all.width, all.height) * 0.1;
    const vb = [all.x - pad, all.y - pad, all.width + pad * 2, all.height + pad * 2];
    svg.setAttribute('viewBox', vb.join(' '));
    svg.removeAttribute('preserveAspectRatio');
    const center = { x: all.x + all.width / 2, y: all.y + all.height / 2 };

    // Find named parts and give each a motion.
    const seen = new Set();
    const parts = [];
    for (const el of svg.querySelectorAll('[data-part], g[id^="component-"]')) {
      if ([...seen].some((s) => s.contains(el))) continue;
      const name = partName(el);
      if (!name) continue;
      const motion = MOTIONS.find(([, re]) => re.test(name))?.[0];
      if (!motion) continue;
      seen.add(el);
      // Wrap so our transform sits outside the part's own, in its parent's coordinates.
      const wrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      el.parentNode.insertBefore(wrap, el);
      wrap.append(el);
      const b = wrap.getBBox();
      const toRoot = svg.getCTM().inverse().multiply(wrap.getCTM());
      const fromRoot = toRoot.inverse();
      const box = { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
      // Only roughly round things spin; a long "rim trim" or "landing gear" spinning looks broken.
      const tooRound = motion === 'spin' && (b.width / b.height > 1.5 || b.height / b.width > 1.5);
      // Big parts ("chest and front leg") would tear the drawing apart when rotated: leave them still.
      const rootBox = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(toRoot), rootO = new DOMPoint(b.x, b.y).matrixTransform(toRoot);
      const share = Math.abs((rootBox.x - rootO.x) * (rootBox.y - rootO.y)) / (all.width * all.height);
      if (tooRound || (motion !== 'spin' && (share > 0.2 || /\b(body|chest|torso|trunk|hull)\b/i.test(name)))) { wrap.replaceWith(el); seen.delete(el); continue; }
      // Pivot: legs/arms from the top, wheels at the center, wings/tails at the edge nearest the body.
      const c = new DOMPoint(center.x, center.y).matrixTransform(fromRoot);
      const pivot = motion === 'walk' ? { x: box.cx, y: box.y }
        : motion === 'spin' ? { x: box.cx, y: box.cy }
        : motion === 'flicker' ? { x: Math.min(Math.max(c.x, box.x), box.x + box.w), y: Math.min(Math.max(c.y, box.y), box.y + box.h) }
        : { x: Math.min(Math.max(c.x, box.x), box.x + box.w), y: Math.min(Math.max(c.y, box.y), box.y + box.h) };
      parts.push({ name, motion, wrap, pivot, box, rootX: new DOMPoint(box.cx, box.cy).matrixTransform(toRoot).x });
    }
    // Legs alternate front/back by position.
    parts.filter((p) => p.motion === 'walk').sort((a, b) => a.rootX - b.rootX).forEach((p, i) => (p.sign = i % 2 ? -1 : 1));
    const kinds = new Set(parts.map((p) => p.motion));
    const motion = kinds.has('walk') ? 'walk' : kinds.has('flap') ? 'flap' : kinds.has('spin') ? 'spin' : kinds.size ? [...kinds][0] : 'bob';

    const fh = height, fw = Math.round(height * (vb[2] / vb[3]));
    const sheet = document.createElement('canvas');
    sheet.width = fw * frames; sheet.height = fh;
    const ctx = sheet.getContext('2d');
    for (let f = 0; f < frames; f++) {
      const ph = (f / frames) * Math.PI * 2, s = Math.sin(ph);
      for (const p of parts) {
        const { x, y } = p.pivot;
        let t = '';
        if (p.motion === 'walk') t = `rotate(${16 * s * (p.sign || 1)} ${x} ${y})`;
        else if (p.motion === 'spin') t = `rotate(${(360 * f) / frames} ${x} ${y})`;
        else if (p.motion === 'flap') t = `rotate(${18 * s} ${x} ${y})`;
        else if (p.motion === 'wag') t = `rotate(${10 * Math.sin(ph * 2)} ${x} ${y})`;
        else if (p.motion === 'flicker') t = `translate(${x} ${y}) scale(${1 + 0.2 * Math.sin(ph * 3)}) translate(${-x} ${-y})`;
        p.wrap.setAttribute('transform', t);
      }
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      try {
        const img = await load(url);
        // Gentle bob for walkers (and squash for things with no movable parts) keeps everything alive.
        const bob = motion === 'walk' ? -Math.abs(s) * fh * 0.04 : motion === 'bob' ? s * fh * 0.03 : 0;
        const sq = motion === 'bob' ? 1 + 0.04 * s : 1;
        const art = sticker(img, fw, fh);
        ctx.save();
        ctx.translate(f * fw + fw / 2, fh);
        ctx.scale(1 / sq, sq);
        ctx.drawImage(art, -fw / 2, -fh + bob, fw, fh);
        ctx.restore();
      } finally { URL.revokeObjectURL(url); }
    }
    return { sheet: sheet.toDataURL('image/png'), frames, fw, fh, motion, parts: parts.map(({ name, motion }) => ({ name, motion })) };
  } finally { host.remove(); }
}

// Sticker look: a thick white outline and a soft shadow. It makes F13's varied styles read as one game
// and lifts every character off a busy backdrop.
function sticker(img, w, h) {
  const t = Math.max(3, Math.round(h * 0.022));
  const inset = t * 2;
  const iw = w - inset * 2, ih = h - inset * 2;
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const o = out.getContext('2d');
  const sil = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const s = sil.getContext('2d');
  for (let a = 0; a < 16; a++) s.drawImage(img, inset + Math.cos((a / 16) * Math.PI * 2) * t, inset + Math.sin((a / 16) * Math.PI * 2) * t, iw, ih);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#fff';
  s.fillRect(0, 0, w, h);
  o.shadowColor = 'rgba(0,0,0,.35)'; o.shadowBlur = t * 2; o.shadowOffsetY = t;
  o.drawImage(sil, 0, 0);
  o.shadowColor = 'transparent';
  o.drawImage(img, inset, inset, iw, ih);
  return out;
}

// A static, cropped image (for the backdrop).
export async function still(svgText, width = 1280) {
  const svg = parseSvg(svgText);
  const vb = (svg.getAttribute('viewBox') || '0 0 1024 1024').split(/[\s,]+/).map(Number);
  const h = Math.round(width * (vb[3] / vb[2]));
  svg.setAttribute('width', width); svg.setAttribute('height', h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const img = await load(url);
    const c = Object.assign(document.createElement('canvas'), { width, height: h });
    c.getContext('2d').drawImage(img, 0, 0, width, h);
    return { src: c.toDataURL('image/png'), w: width, h };
  } finally { URL.revokeObjectURL(url); }
}
