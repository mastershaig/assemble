// True 3D characters from two F13 views (a "visual hull"): the side-view and front-view silhouettes are
// intersected into a solid volume, meshed with marching cubes, and textured by projecting the side photo
// on the sides and the front photo on the front/back.
import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

// Alpha silhouette of a photo, cropped to its bounding box, sampled on demand.
function silhouette(img) {
  const c = document.createElement('canvas');
  const s = Math.min(1, 512 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  return {
    w, h, aspect: w / h,
    // u, v in 0..1 over the bounding box (v = 0 top)
    at(u, v) { const x = Math.round(x0 + u * (w - 1)), y = Math.round(y0 + v * (h - 1)); return d[(y * c.width + x) * 4 + 3] / 255; },
    // texture coordinates (0..1 over the full image) for a bbox-relative point
    uv(u, v) { return [(x0 + u * w) / c.width, 1 - (y0 + v * h) / c.height]; },
  };
}

const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

/**
 * sideSrc / frontSrc: photo data URLs (side view facing right, and front or back view). height: world units.
 * Returns a template compatible with model.js instance()/animate(): { object, parts, width, height, depth, hasWalk, hasFlap }.
 */
export async function buildVolume(sideSrc, frontSrc, height) {
  const [si, fi] = await Promise.all([load(sideSrc), load(frontSrc)]);
  const S = silhouette(si), F = silhouette(fi);
  if (!S || !F) throw new Error('empty silhouette');
  // F13 sometimes ignores "front view" (animals come back in profile again): only carve a hull from a real front view.
  if (F.aspect > 0.95 || F.aspect > S.aspect * 0.9) throw new Error('second view is not a front view');
  // Real-world proportions: both views share the height; widths follow each view's aspect.
  const H = height, L = H * S.aspect, Wd = Math.min(H * F.aspect, L * 1.2);
  const res = 56;
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 });
  const mc = new MarchingCubes(res, mat, false, false, 200000);
  mc.isolation = 0.5;
  // Fill the field: inside where both silhouettes agree. Cube spans [-1,1]; we map it to the character's box.
  const ext = Math.max(L, H, Wd) / 2;
  const f = mc.field;
  for (let k = 0; k < res; k++) for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = ((i / (res - 1)) * 2 - 1) * ext, y = ((j / (res - 1)) * 2 - 1) * ext, z = ((k / (res - 1)) * 2 - 1) * ext;
    const u = x / L + 0.5, v = 0.5 - y / H, w = z / Wd + 0.5;
    let val = 0;
    if (u > 0 && u < 1 && v > 0 && v < 1 && w > 0 && w < 1) val = Math.min(S.at(u, v), F.at(w, v));
    f[i + j * res + k * res * res] = val;
  }
  // Light 3D blur so the hull is smooth and rounded instead of boxy.
  const tmp = new Float32Array(f.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 1; k < res - 1; k++) for (let j = 1; j < res - 1; j++) for (let i = 1; i < res - 1; i++) {
      const n = i + j * res + k * res * res;
      tmp[n] = (f[n] * 2 + f[n - 1] + f[n + 1] + f[n - res] + f[n + res] + f[n - res * res] + f[n + res * res]) / 8;
    }
    f.set(tmp);
  }
  mc.update();
  const count = mc.count;
  if (count < 30) throw new Error('hull too small');
  const pos = mc.geometry.attributes.position.array.slice(0, count * 3);
  const nor = mc.geometry.attributes.normal.array.slice(0, count * 3);
  const geo = new THREE.BufferGeometry();
  for (let i = 0; i < count; i++) { pos[i * 3] *= ext; pos[i * 3 + 1] *= ext; pos[i * 3 + 2] *= ext; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  // Two projections: side photo (x, y) and front photo (z, y); blended by the surface normal in the shader.
  const uvS = new Float32Array(count * 2), uvF = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const v = THREE.MathUtils.clamp(0.5 - y / H, 0, 1);
    uvS.set(S.uv(THREE.MathUtils.clamp(x / L + 0.5, 0, 1), v), i * 2);
    uvF.set(F.uv(THREE.MathUtils.clamp(z / Wd + 0.5, 0, 1), v), i * 2);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvS, 2));
  geo.setAttribute('uvF', new THREE.BufferAttribute(uvF, 2));
  geo.translate(0, H / 2, 0); // feet on the ground
  mc.geometry.dispose();

  const tS = new THREE.Texture(si), tF = new THREE.Texture(fi);
  for (const t of [tS, tF]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; }
  const skin = new THREE.MeshStandardMaterial({ map: tS, roughness: 0.75, metalness: 0 });
  skin.onBeforeCompile = (sh) => {
    sh.uniforms.mapF = { value: tF };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvF; varying vec2 vUvF; varying vec3 vObjN;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvF = uvF; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D mapF; varying vec2 vUvF; varying vec3 vObjN;')
      .replace('#include <map_fragment>', `
        vec4 cS = texture2D(map, vMapUv);
        vec4 cF = texture2D(mapF, vUvF);
        float ws = pow(abs(vObjN.x), 2.0), wf = pow(abs(vObjN.z), 2.0);
        float sum = ws + wf + 1e-4;
        // Where one view is transparent at that point, lean on the other.
        ws *= cS.a; wf *= cF.a;
        vec4 col = (ws + wf) > 1e-4 ? (cS * ws + cF * wf) / (ws + wf) : (cS.a > cF.a ? cS : cF);
        diffuseColor *= vec4(col.rgb, 1.0);`);
  };
  skin.customProgramCacheKey = () => 'spawn-hull';
  const mesh = new THREE.Mesh(geo, skin);
  mesh.castShadow = true;
  const object = new THREE.Group(), body = new THREE.Group();
  object.add(body); body.add(mesh);
  return { object, parts: [{ name: 'solid 3D body', motion: 'hull' }], width: L, height: H, depth: Wd, hasWalk: false, hasFlap: false, hull: true };
}
