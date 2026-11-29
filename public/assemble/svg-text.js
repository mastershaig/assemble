// Text helpers for the SVG markup the manual pages are built from.
const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
export const escapeXml = (text) => String(text).replace(/[&<>]/g, (c) => XML_ESCAPES[c]);

export const svgText = (x, y, text, size, weight = 800, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-family="IBM Plex Sans, Arial, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="#000">${escapeXml(text)}</text>`;
