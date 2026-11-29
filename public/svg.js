// Safe SVG handling and F13 part naming. Every SVG (F13 drawings, generated manual pages, saved part art) passes
// through cleanSvg before it reaches the page: only SVG drawing elements survive, with no scripts, no CSS and no
// outside links, so nothing executable can be injected and nothing can be laid over the page.
const SVG_NS = 'http://www.w3.org/2000/svg';

// The drawing elements the app and F13 use (plus their harmless relatives). Anything else is removed with its content.
const ALLOWED = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan',
  'title', 'desc', 'defs', 'symbol', 'use', 'clipPath', 'mask', 'pattern', 'marker', 'linearGradient', 'radialGradient', 'stop', 'image',
  'filter', 'feGaussianBlur', 'feOffset', 'feMerge', 'feMergeNode', 'feFlood', 'feComposite', 'feColorMatrix', 'feBlend', 'feDropShadow']);
const LOCAL_LINK = /^\s*(#|data:image\/(png|jpe?g|gif|webp);)/i;
const hasOutsideUrl = (value) => [...value.matchAll(/url\(\s*['"]?\s*([^)'"\s]*)/gi)].some((m) => !m[1].startsWith('#'));

// Strip everything that is not a plain drawing: unknown or non-SVG elements, event handlers, CSS (style elements and
// attributes), links that are not a local #fragment or an inline raster image, url() references to anything but
// #fragments, and javascript: values. An outer <svg> keeps no class, so app CSS cannot position it either.
export function cleanSvg(root) {
  for (const el of [...root.querySelectorAll('*')]) if (!isAllowed(el)) el.remove();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase();
      const unsafe = name.startsWith('on') || name === 'style' || name === 'xml:base' || /javascript:/i.test(a.value)
        || (/href$/.test(name) && !LOCAL_LINK.test(a.value)) || (!/href$/.test(name) && hasOutsideUrl(a.value));
      if (unsafe) el.removeAttribute(a.name);
    }
  }
  if (root.localName === 'svg') root.removeAttribute('class'); // an outer <svg> is the only element CSS can position
  return root;
}

const isAllowed = (el) => el.namespaceURI === SVG_NS && ALLOWED.has(el.localName);

export function parseSvg(text) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg') throw new Error('Not an SVG');
  cleanSvg(root);
  for (const t of root.querySelectorAll('title, desc')) t.remove();
  return document.importNode(root, true);
}

// Put SVG markup built by the app into an element without innerHTML: parsed in an inert document, cleaned, then
// adopted. Falls back to the HTML parser if the markup is not well-formed XML; either way only SVG elements are
// adopted (an HTML root, such as an unclosed <div>, is dropped).
export function setSvg(host, markup) {
  let doc = new DOMParser().parseFromString(String(markup), 'image/svg+xml');
  // Markup without xmlns parses as a non-SVG element: the HTML parser puts <svg> in the SVG namespace, so it is used then.
  let nodes = doc.querySelector('parsererror') || doc.documentElement.namespaceURI !== SVG_NS ? null : [doc.documentElement];
  if (!nodes) {
    doc = new DOMParser().parseFromString(`<body>${markup}</body>`, 'text/html');
    nodes = [...doc.body.children];
  }
  nodes = nodes.filter(isAllowed);
  nodes.forEach(cleanSvg);
  host.replaceChildren(...nodes.map((n) => document.importNode(n, true)));
}

// F13 names parts as data-part="x" or as <g id="component-N"> with a <!--name--> comment inside.
export function partName(el) {
  const dataPart = el.getAttribute?.('data-part');
  if (dataPart) return dataPart.replace(/[-_]+/g, ' ');
  if (!/^component-\d+$/.test(el.getAttribute?.('id') || '')) return null;
  const comment = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_COMMENT).nextNode();
  return comment ? comment.nodeValue.trim() : 'part';
}

const loadImage = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// Render an SVG element at w×h and return its canvas and RGBA pixels.
export async function raster(svg, w, h) {
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const img = await loadImage(url);
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return { canvas, data: ctx.getImageData(0, 0, w, h).data };
  } finally { URL.revokeObjectURL(url); }
}
