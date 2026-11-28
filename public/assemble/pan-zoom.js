// Pan and zoom an element inside a viewport: wheel or pinch to zoom, drag to pan, double-click to zoom in or reset.
const WHEEL_SENSITIVITY = 0.0018;
const DOUBLE_CLICK_ZOOM = 3, RESET_ABOVE = 1.5;

export function panZoom(viewport, content, { min = 1, max = 10 } = {}) {
  const view = { zoom: 1, x: 0, y: 0 };
  const pointers = new Map();
  let pinch = null;

  const apply = () => { content.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`; };
  const set = (zoom, x, y) => { Object.assign(view, { zoom, x, y }); apply(); };
  const reset = () => set(1, 0, 0);
  const zoomAt = (px, py, zoom) => {
    const next = Math.min(max, Math.max(min, zoom));
    set(next, px - ((px - view.x) * next) / view.zoom, py - ((py - view.y) * next) / view.zoom);
  };
  const pointerPosition = (e) => { const r = viewport.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pointerSpread = () => { const [a, b] = [...pointers.values()]; return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], distance: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = pointerPosition(e);
    zoomAt(x, y, view.zoom * Math.exp(-e.deltaY * WHEEL_SENSITIVITY));
  }, { passive: false });
  viewport.addEventListener('pointerdown', (e) => {
    viewport.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pointerPosition(e));
    if (pointers.size === 2) pinch = { distance: pointerSpread().distance, zoom: view.zoom };
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const position = pointerPosition(e), previous = pointers.get(e.pointerId);
    pointers.set(e.pointerId, position);
    if (pointers.size === 2 && pinch) {
      const { mid, distance } = pointerSpread();
      zoomAt(mid[0], mid[1], (pinch.zoom * distance) / pinch.distance);
    } else set(view.zoom, view.x + position[0] - previous[0], view.y + position[1] - previous[1]);
  });
  const release = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; };
  viewport.addEventListener('pointerup', release);
  viewport.addEventListener('pointercancel', release);
  viewport.addEventListener('dblclick', (e) => {
    const [x, y] = pointerPosition(e);
    if (view.zoom > RESET_ABOVE) reset(); else zoomAt(x, y, DOUBLE_CLICK_ZOOM);
  });

  const zoomBy = (factor) => { const r = viewport.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, view.zoom * factor); };
  return { reset, set, zoomBy };
}
