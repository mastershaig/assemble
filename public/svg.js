// Safe SVG handling and F13 part naming. Every SVG (F13 drawings, generated manual pages) passes
// through cleanSvg before it reaches the page, so nothing executable can be injected.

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
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('Not an SVG');
  cleanSvg(root);
  for (const t of root.querySelectorAll('title, desc')) t.remove();
  return document.importNode(root, true);
}

// Put SVG markup built by the app into an element without innerHTML: parsed in an inert document, cleaned, then
// adopted. Falls back to the HTML parser if the markup is not well-formed XML.
export function setSvg(host, markup) {
  let doc = new DOMParser().parseFromString(String(markup), 'image/svg+xml');
  let nodes = doc.querySelector('parsererror') ? null : [doc.documentElement];
  if (!nodes) {
    doc = new DOMParser().parseFromString(`<body>${markup}</body>`, 'text/html');
    nodes = [...doc.body.children];
  }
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
