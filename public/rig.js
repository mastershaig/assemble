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

export function parseSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('Not an SVG');
  for (const bad of root.querySelectorAll('script, foreignObject, iframe')) bad.remove();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || (/href$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
  }
  for (const t of root.querySelectorAll('title, desc')) t.remove();
  return document.importNode(root, true);
}

const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

/**
 * Returns { sheet: dataURL, frames, fw, fh, parts: [{name, motion}], motion: 'walk'|'spin'|... }
 */
export async function rig(svgText, { frames = 8, height = 180 } = {}) {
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
      if (motion === 'spin' && (b.width / b.height > 1.5 || b.height / b.width > 1.5)) { el.parentNode === wrap && wrap.replaceWith(el); seen.delete(el); continue; }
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
        if (p.motion === 'walk') t = `rotate(${26 * s * (p.sign || 1)} ${x} ${y})`;
        else if (p.motion === 'spin') t = `rotate(${(360 * f) / frames} ${x} ${y})`;
        else if (p.motion === 'flap') t = `rotate(${24 * s} ${x} ${y})`;
        else if (p.motion === 'wag') t = `rotate(${14 * Math.sin(ph * 2)} ${x} ${y})`;
        else if (p.motion === 'flicker') t = `translate(${x} ${y}) scale(${1 + 0.2 * Math.sin(ph * 3)}) translate(${-x} ${-y})`;
        p.wrap.setAttribute('transform', t);
      }
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      try {
        const img = await load(url);
        // Gentle bob for walkers (and squash for things with no movable parts) keeps everything alive.
        const bob = motion === 'walk' ? -Math.abs(s) * fh * 0.04 : motion === 'bob' ? s * fh * 0.03 : 0;
        const sq = motion === 'bob' ? 1 + 0.04 * s : 1;
        ctx.save();
        ctx.translate(f * fw + fw / 2, fh);
        ctx.scale(1 / sq, sq);
        ctx.drawImage(img, -fw / 2, -fh + bob, fw, fh);
        ctx.restore();
      } finally { URL.revokeObjectURL(url); }
    }
    return { sheet: sheet.toDataURL('image/png'), frames, fw, fh, motion, parts: parts.map(({ name, motion }) => ({ name, motion })) };
  } finally { host.remove(); }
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
