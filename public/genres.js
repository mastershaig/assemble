// Extra game types built on the shared Spawn world (sky, lights, F13 3D models, bursts, HUD).
// Each returns { step(dt), camera(dt), click?(ndc), onGoal?(), hint, stride? }.
import * as THREE from 'three';
import { buildTrack, KITS } from './tracks.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const ray = new THREE.Raycaster();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// ---------- Arena: top-down diorama survival. Move anywhere, auto-fire, enemies swarm from all sides. ----------
export function arena(G) {
  const { S, hero, scene, camera, ground } = G;
  ground.position.z = 0;
  hero.x = 0; hero.z = 0; hero.y = 0;
  let face = 1, moving = false, fireT = 0, foeT = 3, spawnT = 1.2, gemT = 2;
  const shots = [], foes = [];
  // Scatter scenery around the arena like a diorama.
  const layout = () => {
    for (const e of G.ents) if (e.alive && e.role === 'prop' && !e.placed) {
      let x, z;
      do { x = THREE.MathUtils.randFloat(-34, 34); z = THREE.MathUtils.randFloat(-34, 20); } while (Math.hypot(x, z) < 7);
      e.x = x; e.z = z; e.placed = true;
      e.inst.object.position.set(x, 0, z);
    }
  };
  layout();
  const target = new THREE.Vector3();
  const spawn = (role, big = 1) => {
    const a = Math.random() * Math.PI * 2, r = 22;
    const e = G.add(role, hero.x + Math.cos(a) * r, 0, hero.z + Math.sin(a) * r);
    e.hp = big > 1 ? 30 : 1; e.big = big;
    if (big > 1) { e.inst.object.scale.setScalar(big); e.w *= big; e.h *= big; }
    return e;
  };
  return {
    hint: 'WASD / arrows to move · hold the mouse to aim and fire',
    stride: () => (moving ? 1 : 0.15),
    onGoal() {
      const b = spawn('enemy', 2.6); b.boss = true; b.maxHp = b.hp;
      G.bossUI(b);
    },
    step(dt) {
      layout();
      // Movement: keys, or steer toward the pointer while it's held.
      let mx = (G.keys.has('KeyD') || G.keys.has('ArrowRight') ? 1 : 0) - (G.keys.has('KeyA') || G.keys.has('ArrowLeft') ? 1 : 0);
      let mz = (G.keys.has('KeyS') || G.keys.has('ArrowDown') ? 1 : 0) - (G.keys.has('KeyW') || G.keys.has('ArrowUp') ? 1 : 0);
      ray.setFromCamera(G.pointer.ndc, camera);
      const aimed = ray.ray.intersectPlane(floor, target);
      const len = Math.hypot(mx, mz);
      moving = len > 0;
      if (moving) {
        const sp = 8.5 * dt / len;
        hero.x = THREE.MathUtils.clamp(hero.x + mx * sp, -38, 38);
        hero.z = THREE.MathUtils.clamp(hero.z + mz * sp, -38, 24);
        if (Math.abs(mx) > 0.05) face = Math.sign(mx);
      }
      hero.inst.object.position.set(hero.x, 0, hero.z);
      hero.inst.object.rotation.y += ((face > 0 ? 0 : Math.PI) - hero.inst.object.rotation.y) * Math.min(1, dt * 12);
      hero.inst.object.visible = S.hurtT < S.t || Math.floor(S.t * 12) % 2 === 0;

      if ((spawnT -= dt) <= 0) { spawnT = Math.max(0.35, 1.3 - S.t * 0.012) * (S.boss ? 1.8 : 1); const e = spawn('enemy'); e.hp = 1 + Math.floor(S.t / 30); }
      if ((gemT -= dt) <= 0) { gemT = 3; const a = Math.random() * 6.28; const g = G.add('pickup', hero.x + Math.cos(a) * 9, 0.8, hero.z + Math.sin(a) * 9); g.gem = true; }

      // Hold the mouse to fire the hero's attack where you aim.
      if ((fireT -= dt) <= 0 && G.pointer.down && aimed) {
        fireT = S.power > S.t ? 0.15 : 0.32;
        const d = new THREE.Vector3(target.x - hero.x, 0, target.z - hero.z).normalize();
        const s = G.makeShot('shot', hero.x, hero.h * 0.55, hero.z);
        s.rotation.y = -Math.atan2(d.z, d.x);
        s.userData = { vx: d.x * 22, vz: d.z * 22, life: 1.1 };
        shots.push(s); G.sfx('shoot');
        if (Math.abs(d.x) > 0.1) face = Math.sign(d.x);
      }
      // Enemies near you throw their attack.
      if ((foeT -= dt) <= 0) {
        foeT = Math.max(0.8, 2.6 - S.t * 0.02);
        const near = G.ents.filter((e) => e.alive && e.role === 'enemy' && Math.hypot(e.x - hero.x, e.z - hero.z) < 13);
        const from = S.boss && S.boss.alive ? S.boss : near[Math.floor(Math.random() * near.length)];
        if (from) for (let k = 0; k < (from.boss ? 5 : 1); k++) {
          const a = Math.atan2(hero.z - from.z, hero.x - from.x) + (k - (from.boss ? 2 : 0)) * 0.25;
          const f = G.makeShot('foe', from.x, 1.2, from.z);
          f.rotation.y = -a + Math.PI;
          f.userData = { vx: Math.cos(a) * 9, vz: Math.sin(a) * 9, life: 3 };
          foes.push(f);
        }
      }
      for (let i = foes.length - 1; i >= 0; i--) {
        const f = foes[i], u = f.userData;
        f.position.x += u.vx * dt; f.position.z += u.vz * dt; u.life -= dt;
        const hit = Math.hypot(f.position.x - hero.x, f.position.z - hero.z) < 0.9;
        if (hit) G.hurt();
        if (hit || u.life <= 0) { scene.remove(f); foes.splice(i, 1); }
      }
      G.shield.visible = S.shield > S.t;
      if (G.shield.visible) { G.shield.position.set(hero.x, hero.h * 0.5, hero.z); G.shield.scale.setScalar(hero.h * 0.75); }
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i], u = s.userData;
        s.position.x += u.vx * dt; s.position.z += u.vz * dt; u.life -= dt;
        const hit = G.ents.find((e) => e.alive && e.role === 'enemy' && Math.hypot(e.x - s.position.x, e.z - s.position.z) < Math.max(0.9, e.w * 0.35));
        if (hit || u.life <= 0) { scene.remove(s); shots.splice(i, 1); }
        if (hit) {
          hit.hp--; G.flash(hit);
          G.burst(hit.x, hit.h * 0.5, G.W.accent, 14, 6, hit.z);
          if (hit.boss) G.bossHit(hit);
          else if (hit.hp <= 0) { G.kill(hit); G.sfx('boom'); const g = G.add('pickup', hit.x, 0.8, hit.z); g.gem = true; g.drop = true; }
        }
      }
      for (const e of G.ents) {
        if (!e.alive || e === hero || e.role === 'prop') continue;
        if (e.role === 'enemy') {
          const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 1;
          const sp = (e.boss ? 2.6 : 3 + Math.min(3, S.t * 0.03)) * dt;
          e.x += (dx / d) * sp; e.z += (dz / d) * sp;
          e.inst.object.rotation.y += ((dx >= 0 ? Math.PI : 0) - e.inst.object.rotation.y) * Math.min(1, dt * 8); // enemies are drawn facing left
          if (d < (hero.w + e.w) * 0.28) { G.hurt(); e.x -= (dx / d) * 2; e.z -= (dz / d) * 2; }
        } else if (e.gem) {
          e.inst.object.rotation.y += dt * 3;
          if (Math.hypot(hero.x - e.x, hero.z - e.z) < 1.6) { if (e.drop) { G.kill(e); G.gain(e.x, 1, e.z); } else G.collect(e); }
        }
        e.inst.object.position.set(e.x, e.y, e.z);
      }
    },
    camera() {
      camera.position.lerp(new THREE.Vector3(hero.x, 8.5 + S.shakeY, hero.z + 13.5), 0.12);
      camera.lookAt(hero.x, 1.2, hero.z - 1);
    },
  };
}

// ---------- Shooting gallery: enemies pop up from behind cover; click them before they strike. ----------
export function gallery(G) {
  const { S, hero, scene, camera } = G;
  hero.inst.object.visible = false; hero.ghost = true;
  const slots = [];
  const covers = G.ents.filter((e) => e.alive && e.role === 'prop');
  const rows = [[-2, 5, -8, 8], [-8, 4, -11, 11]];
  let ci = 0;
  for (const [z, n, x0, x1] of rows) for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    slots.push({ x, z: z - 0.9, busy: false });
    const c = covers[ci++];
    if (c) { c.x = x; c.z = z; c.fixed = true; c.inst.object.position.set(x, 0, z); c.inst.object.scale.setScalar(z > -4 ? 0.7 : 0.9); }
  }
  for (const c of covers.slice(ci)) G.kill(c);
  let popT = 1.6, combo = 0, birdT = 4;
  const incoming = [];
  // The player's weapon (the hero), held in first person.
  scene.add(camera);
  const gun = G.tpl.hero ? (() => { const g = new THREE.Group(); const m = skeletonClone(G.hero.inst.object); m.visible = true; m.position.y = -G.tpl.hero.height / 2; g.add(m); g.position.set(2.0, -1.35, -4.2); g.rotation.y = -0.45; g.scale.setScalar(Math.min(0.75, 2.6 / Math.max(0.1, G.tpl.hero.width))); camera.add(g); return g; })() : null;
  S.lives = Math.max(S.lives, 5); G.hudUpdate();
  const pop = () => {
    const free = slots.filter((s) => !s.busy);
    if (!free.length) return;
    const sl = free[Math.floor(Math.random() * free.length)];
    sl.busy = true;
    const e = G.add('enemy', sl.x, -3, sl.z);
    Object.assign(e, { slot: sl, phase: 'up', t: 0, hold: Math.max(1.3, 3 - S.t * 0.025) });
  };
  document.body.classList.add('aiming');
  return {
    hint: 'Click / tap the enemies before they strike!',
    stride: () => 0.6,
    onGoal() {
      const b = G.add('enemy', 0, -4, -4.5);
      b.boss = true; b.big = 2.2; b.hp = b.maxHp = 14; b.phase = 'boss'; b.t = 0;
      b.inst.object.scale.setScalar(b.big); b.w *= b.big; b.h *= b.big;
      G.bossUI(b);
    },
    click(ndc) {
      ray.setFromCamera(ndc, camera);
      const targets = G.ents.filter((e) => e.alive && (e.role === 'enemy' || e.role === 'pickup') && e.phase !== 'down');
      const hits = ray.intersectObjects(targets.map((e) => e.inst.object), true);
      if (!hits.length) { combo = 0; G.sfx('shoot'); return; }
      let o = hits[0].object; const e = targets.find((t) => { let n = o; while (n) { if (n === t.inst.object) return true; n = n.parent; } return false; });
      if (!e) return;
      const p = hits[0].point;
      G.burst(p.x, p.y, G.W.accent, 16, 7, p.z);
      if (gun) { gun.position.z = -3.7; gun.rotation.z = 0.25; }
      const shot = G.makeShot('shot', p.x, p.y, p.z); setTimeout(() => scene.remove(shot), 120);
      if (e.role === 'pickup') { G.collect(e); return; }
      if (e.boss) { G.bossHit(e); return; }
      e.phase = 'down'; e.t = 0; combo++;
      G.sfx('boom');
      if (combo > 1 && combo % 3 === 0) G.toast(`🔥 ${combo}× combo!`, 900);
      G.gain(p.x, p.y, p.z);
      if (combo >= 5) G.gain(p.x, p.y, p.z);
    },
    step(dt) {
      if (gun) { gun.position.z += (-4.2 - gun.position.z) * dt * 8; gun.rotation.z *= 1 - dt * 8; }
      for (let i = incoming.length - 1; i >= 0; i--) {
        const f = incoming[i], u = f.userData;
        u.t += dt * 1.4;
        f.position.lerpVectors(u.from, camera.position.clone().add(new THREE.Vector3(0, -0.6, -1.5)), Math.min(1, u.t));
        f.scale.setScalar(1 + u.t * 2.5);
        if (u.t >= 1) { G.hurt(); scene.remove(f); incoming.splice(i, 1); }
      }
      if ((popT -= dt) <= 0) { popT = Math.max(0.45, 1.25 - S.t * 0.01) * (S.boss ? 1.7 : 1); pop(); }
      if ((birdT -= dt) <= 0) { birdT = 6; const b = G.add('pickup', -14, THREE.MathUtils.randFloat(5.5, 7), -3); b.fly = true; }
      for (const e of G.ents) {
        if (!e.alive || e === hero || e.role === 'prop') continue;
        if (e.fly) { e.x += 4 * dt; e.inst.object.rotation.y += dt * 3; if (e.x > 15) G.kill(e); }
        else if (e.phase === 'boss') {
          e.t += dt; e.x = Math.sin(e.t * 0.9) * 6; e.y += (0 - e.y) * dt * 2;
          if (e.t % 3.2 < dt) { G.hurt(); G.toast('💥 The boss strikes!', 900); }
        } else if (e.slot) {
          e.t += dt;
          if (e.phase === 'up') { e.y += (0.2 - e.y) * dt * 10; if (e.t > 0.25) { e.phase = 'hold'; e.t = 0; } }
          else if (e.phase === 'hold') {
            e.inst.object.rotation.z = Math.sin(S.t * 10) * 0.05;
            if (e.t > e.hold) {
              // It fires its attack straight at you.
              const f = G.makeShot('foe', e.x, e.y + e.h * 0.55, e.z + 0.5);
              f.userData = { t: 0, from: f.position.clone() };
              incoming.push(f); combo = 0; e.phase = 'down'; e.t = 0; G.sfx('shoot');
            }
          }
          else if (e.phase === 'down') { e.y -= dt * 14; if (e.y < -4) { e.slot.busy = false; G.kill(e); } }
        }
        e.inst.object.position.set(e.x, e.y, e.z);
      }
    },
    camera() { camera.position.set(0, 3.4 + S.shakeY, 15); camera.lookAt(0, 2.2, -3); },
    dispose() { document.body.classList.remove('aiming'); if (gun) camera.remove(gun); },
  };
}

// ---------- Stacker: tap to drop the swinging piece onto a tower that sways if you're sloppy. ----------
export function stacker(G) {
  const { S, hero, scene, camera } = G;
  hero.inst.object.visible = false; hero.ghost = true;
  const tower = new THREE.Group();
  scene.add(tower);
  const base = new THREE.Mesh(new THREE.BoxGeometry(6, 0.8, 4), new THREE.MeshStandardMaterial({ color: new THREE.Color(G.W.ground).offsetHSL(0, 0, -0.08), roughness: 0.7 }));
  base.position.y = 0.4; base.receiveShadow = true; base.castShadow = true;
  scene.add(base);
  // The tower is the whole show: no scenery in the way.
  const placeProp = (p) => { p.alive = false; scene.remove(p.inst.object); };
  G.ents.filter((e) => e.alive && e.role === 'prop').forEach(placeProp);
  const pieceH = () => G.tpl.hero.height * 0.82;
  let topY = 0.8, topX = 0, lean = 0, cur = null, falling = [], perfect = 0;
  const next = () => {
    cur = G.add('hero', 0, 0, 0);
    cur.ghost = true; cur.state = 'swing'; cur.t = Math.random() * 6;
    cur.inst.object.visible = true;
  };
  next();
  return {
    hint: 'Tap / Space to drop — line them up for PERFECT!',
    placeProp,
    stride: () => 0,
    onGoal() { G.end(true); },
    step(dt) {
      const swingY = topY + 4.5;
      if (cur.state === 'swing') {
        cur.t += dt * (1.1 + Math.min(1.4, S.score * 0.06));
        cur.x = Math.sin(cur.t) * 6.5; cur.y = swingY;
        cur.inst.object.rotation.z = -Math.cos(cur.t) * 0.12;
        if (G.input.pressed) { cur.state = 'drop'; cur.vy = 0; G.sfx('jump'); }
      } else if (cur.state === 'drop') {
        cur.vy -= 40 * dt; cur.y += cur.vy * dt;
        cur.inst.object.rotation.z *= 0.85;
        if (cur.y <= topY) {
          const dx = cur.x - topX, w = cur.w * 0.62;
          if (Math.abs(dx) < w) {
            cur.y = topY; cur.state = 'placed'; cur.inst.object.rotation.z = 0;
            scene.remove(cur.inst.object); tower.add(cur.inst.object);
            cur.inst.object.position.set(cur.x, topY, 0);
            lean += dx * 0.02;
            topX = cur.x; topY += pieceH();
            if (Math.abs(dx) < 0.3) { perfect++; G.toast(perfect > 1 ? `✨ PERFECT ×${perfect}` : '✨ PERFECT!', 800); G.gain(cur.x, topY, 0); topX = cur.x; lean *= 0.6; } else perfect = 0;
            G.burst(cur.x, topY - pieceH() * 0.5, '#ffffff', 10, 4);
            G.gain(cur.x, topY, 0);
            S.shake = 0.12;
            if (!S.over) next();
          } else {
            cur.state = 'fall'; cur.spin = Math.sign(dx) * 3; perfect = 0;
            G.hurt();
            falling.push(cur);
            if (!S.over) next();
          }
        }
      }
      for (const f of falling) { f.vy -= 30 * dt; f.y += f.vy * dt; f.x += f.spin * dt; f.inst.object.rotation.z -= f.spin * dt * 0.6; }
      falling = falling.filter((f) => (f.y > -20 ? true : (G.kill(f), false)));
      for (const e of [cur, ...falling]) if (e?.alive && e.state !== 'placed') e.inst.object.position.set(e.x, e.y, 0);
      // The tower sways more the sloppier it gets.
      tower.rotation.z = Math.sin(S.t * 1.6) * Math.min(0.12, Math.abs(lean)) + lean * 0.3;
    },
    camera() {
      const y = topY + 2.5;
      camera.position.lerp(new THREE.Vector3(0, y + 2 + S.shakeY, 17), 0.08);
      camera.lookAt(0, y, 0);
    },
  };
}

export const GENRES = { arena, gallery, stacker };

// ---------- Lane runner (Subway Surfers / Temple Run): run INTO the screen, switch 3 lanes, jump. ----------
export function lanes(G) {
  const { S, hero, scene, camera, ground } = G;
  const LANE = 2.8;
  // A real track, picked to fit the game (highway, ocean boardwalk, city street, neon, snow road).
  const kit = KITS.includes(G.spec.track) ? G.spec.track : G.W.mood === 'space' ? 'neon' : G.spec.weather === 'snow' ? 'snow' : 'highway';
  const track = buildTrack(kit, G.W);
  scene.add(track.group);
  ground.visible = false;
  const pillEl = document.getElementById('pill');
  pillEl.hidden = false;
  let streak = 0, streakT = 0;
  let lane = 0, lx = 0, vy = 0, y = 0, jumps = 0, spawnT = 1.2, coinT = 0.6, dist = 0, shotT = 0;
  const shotsL = [], foesL = [];
  // Espresso often draws animals in profile even when asked for a rear view: turn profiles into the screen.
  const sideView = (role) => G.tpl[role] && G.tpl[role].width / G.tpl[role].height > 1.2;
  // Solid 3D (visual hull) characters can turn fully; flat profiles turn partway so they still read.
  const yawFor = (role) => (G.tpl[role]?.hull ? Math.PI / 2 : sideView(role) ? Math.PI * 0.32 : 0);
  hero.x = 0; hero.z = 0;
  // Road stripes between lanes.
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 });

  // Scenery lines both sides of the track.
  const props = G.ents.filter((e) => e.alive && e.role === 'prop');
  let pi = 0;
  const placeProp = (p) => { p.x = (pi % 2 ? 1 : -1) * THREE.MathUtils.randFloat(6, 12); p.z = -(pi++ % 14) * 9; p.inst.object.position.set(p.x, 0, p.z); };
  props.forEach(placeProp);
  const swipe = { x: 0, active: false };
  addEventListener('pointerdown', (e) => { swipe.x = e.clientX; swipe.active = true; });
  addEventListener('pointerup', (e) => { if (!swipe.active) return; swipe.active = false; const dx = e.clientX - swipe.x; if (Math.abs(dx) > 40) lane = Math.max(-1, Math.min(1, lane + Math.sign(dx))); });
  let lastKeys = new Set();
  const pressed = (c) => G.keys.has(c) && !lastKeys.has(c);
  return {
    dispose() { scene.remove(track.group); pillEl.hidden = true; },
    hint: '← → (or swipe) to switch lanes · Space / ↑ to jump · click to throw',
    placeProp,
    stride: () => 1.3,
    aims: false,
    heroSpeed: 8,
    onGoal() {
      const b = G.add('enemy', 0, 0, -26); b.boss = true; b.big = 2.4; b.hp = b.maxHp = 10; b.lane = 0; b.t = 0;
      b.inst.object.scale.setScalar(b.big); b.w *= b.big; b.h *= b.big;
      G.bossUI(b);
    },
    step(dt) {
      const v = S.speed * 1.6;
      dist += v * dt;
      if (pressed('ArrowLeft') || pressed('KeyA')) lane = Math.max(-1, lane - 1);
      if (pressed('ArrowRight') || pressed('KeyD')) lane = Math.min(1, lane + 1);
      if ((pressed('Space') || pressed('ArrowUp') || pressed('KeyW')) && jumps < 2) { vy = jumps ? 11 : 13; jumps++; G.sfx('jump'); }
      lastKeys = new Set(G.keys);
      lx += (lane * LANE - lx) * Math.min(1, dt * 14);
      vy -= 38 * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; jumps = 0; }
      hero.x = lx; hero.y = y;
      const o = hero.inst.object;
      o.position.set(lx, y, 0);
      o.rotation.set(0, yawFor('hero'), (lane * LANE - lx) * -0.12);
      o.visible = S.hurtT < S.t || Math.floor(S.t * 12) % 2 === 0;
      track.update(dt, v, S.t);
      if ((streakT -= dt) <= 0) streak = 0;
      pillEl.textContent = `${Math.round(dist)} m · ${Math.round(v * 4.5)} km/h${streak > 1 ? ` · ×${streak}` : ''}`;
      // Throw forward down your lane.
      if ((shotT -= dt) <= 0 && G.pointer.down && !swipe.active) {
        shotT = S.power > S.t ? 0.3 : 0.7;
        const s = G.makeShot('shot', lx, y + hero.h * 0.6, -0.5); s.rotation.y = Math.PI / 2; s.userData = { lane: lx, life: 1.4 }; shotsL.push(s); G.sfx('shoot');
      }
      if ((spawnT -= dt) <= 0) {
        spawnT = Math.max(0.5, 1.25 - S.t * 0.01) * (S.boss ? 1.6 : 1);
        const l = Math.floor(Math.random() * 3) - 1;
        const e = G.add('enemy', l * LANE, 0, -70); e.lane = l; e.hp = 1;
        e.inst.object.rotation.y = yawFor("enemy"); // drawn facing left: turn toward the camera
        if (Math.random() < 0.3) { const l2 = ((l + 2) % 3) - 1; const e2 = G.add('enemy', l2 * LANE, 0, -70); e2.lane = l2; e2.hp = 1; }
      }
      if ((coinT -= dt) <= 0) {
        coinT = 1.1;
        const l = Math.floor(Math.random() * 3) - 1, high = Math.random() < 0.3;
        for (let k = 0; k < 5; k++) { const c = G.add('pickup', l * LANE, high ? 3 : 0.9, -70 - k * 2.2); c.lane = l; }
      }
      for (const e of G.ents) {
        if (!e.alive || e === hero) continue;
        if (e.role === 'prop') { e.z += v * dt; if (e.z > 12) e.z -= 130; e.inst.object.position.z = e.z; continue; }
        if (e.boss) {
          e.t += dt;
          if (Math.floor(e.t / 1.6) !== Math.floor((e.t - dt) / 1.6)) { e.lane = Math.floor(Math.random() * 3) - 1; const f = G.makeShot('foe', e.lane * LANE, 1.2, e.z + 1); f.userData = { lane: e.lane * LANE, life: 4 }; foesL.push(f); }
          e.x += (e.lane * LANE - e.x) * Math.min(1, dt * 4);
          e.inst.object.position.set(e.x, 0, e.z);
          continue;
        }
        e.z += v * dt * (e.role === 'enemy' ? 1.15 : 1);
        if (e.role === 'pickup') e.inst.object.rotation.y += dt * 4;
        e.inst.object.position.set(e.x, e.y, e.z);
        if (e.z > 8) { G.kill(e); continue; }
        if (Math.abs(e.z) < 0.9 && Math.abs(e.x - lx) < 1.2) {
          if (e.role === 'pickup' && Math.abs(e.y - y - 0.9) < 1.6) { G.collect(e); streak++; streakT = 1.2; if (streak % 5 === 0) G.gain(e.x, 2, e.z); }
          else if (e.role === 'enemy' && y < e.h * 0.55) { G.kill(e); G.hurt(); }
        }
      }
      for (let i = shotsL.length - 1; i >= 0; i--) {
        const s = shotsL[i]; s.position.z -= 30 * dt; s.userData.life -= dt;
        const hit = G.ents.find((e) => e.alive && e.role === 'enemy' && Math.abs(e.x - s.position.x) < Math.max(1.2, e.w * 0.3) && Math.abs(e.z - s.position.z) < 1.2);
        if (hit || s.userData.life <= 0) { scene.remove(s); shotsL.splice(i, 1); }
        if (hit?.boss) G.bossHit(hit);
        else if (hit) { G.flash(hit); G.kill(hit); G.sfx('boom'); G.burst(hit.x, 1, G.W.accent, 18, 7, hit.z); G.gain(hit.x, 1.5, hit.z); }
      }
      for (let i = foesL.length - 1; i >= 0; i--) {
        const f = foesL[i]; f.position.z += 16 * dt; f.userData.life -= dt; f.rotation.x += dt * 6;
        const hit = Math.abs(f.position.z) < 0.8 && Math.abs(f.userData.lane - lx) < 1.2 && y < 1.5;
        if (hit) G.hurt();
        if (hit || f.position.z > 8) { scene.remove(f); foesL.splice(i, 1); }
      }
    },
    camera() {
      camera.position.lerp(new THREE.Vector3(lx * 0.5, 4.2 + y * 0.3 + S.shakeY, 8.5), 0.15);
      camera.lookAt(lx * 0.4, 1.6, -10);
    },
  };
}

// ---------- Slicer (Fruit Ninja): swipe to slice tossed objects in half; don't slice the bombs. ----------
export function slicer(G) {
  const { S, hero, scene, camera, renderer } = G;
  hero.inst.object.visible = false; hero.ghost = true;
  renderer.localClippingEnabled = true;
  let tossT = 1, strikes = 0;
  const flying = [], halves = [];
  // Blade trail.
  const trailPts = [];
  const trailGeo = new THREE.BufferGeometry();
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(G.W.accent).multiplyScalar(2), transparent: true }));
  scene.add(trail);
  const placeProp = (p) => { p.x = THREE.MathUtils.randFloat(-22, 22); p.z = THREE.MathUtils.randFloat(-26, -14); p.inst.object.position.set(p.x, -3, p.z); p.inst.object.scale.setScalar(0.9); p.fixed = true; };
  G.ents.filter((e) => e.alive && e.role === 'prop').forEach(placeProp);
  const toss = (role) => {
    const x = THREE.MathUtils.randFloat(-7, 7);
    const e = G.add(role, x, -6, 0);
    e.vx = THREE.MathUtils.randFloat(-2.5, 2.5) - x * 0.25; e.vy = THREE.MathUtils.randFloat(15, 19); e.spin = THREE.MathUtils.randFloat(-3, 3);
    flying.push(e);
  };
  // Real slicing: two copies of the F13 model, each clipped by the blade's plane, flying apart.
  const slice = (e, dir) => {
    const n = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
    for (const side of [1, -1]) {
      const plane = new THREE.Plane();
      const o = skeletonClone(e.inst.object);
      o.traverse((m) => { if (m.isMesh) m.material = [].concat(m.material).map((mm) => { const c = mm.clone(); c.clippingPlanes = [plane]; c.clipShadows = true; return c; }); });
      scene.add(o);
      halves.push({ o, plane, r0: o.rotation.z, n: n.clone().multiplyScalar(side), center: new THREE.Vector3(e.x, e.y + e.h / 2, 0), vx: e.vx + n.x * side * 4, vy: e.vy * 0.3 + n.y * side * 4, spin: side * 3, life: 1.6, ox: o.position.clone() });
    }
    G.kill(e); scene.remove(e.inst.object);
  };
  let combo = 0, comboT = 0;
  return {
    hint: 'Swipe to slice! Don\'t slice the bombs, don\'t let the good ones fall.',
    placeProp,
    stride: () => 0,
    aims: true,
    onGoal() { G.end(true); },
    step(dt) {
      if ((tossT -= dt) <= 0) {
        tossT = Math.max(0.45, 1.3 - S.t * 0.012);
        const n = 1 + (Math.random() < 0.4 ? 1 : 0) + (S.t > 25 && Math.random() < 0.3 ? 1 : 0);
        for (let k = 0; k < n; k++) toss(Math.random() < 0.22 + Math.min(0.15, S.t * 0.003) ? 'enemy' : 'pickup');
      }
      // Blade: sample the pointer while held.
      const ray = new THREE.Raycaster(); ray.setFromCamera(G.pointer.ndc, camera);
      const p = new THREE.Vector3(); ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p);
      if (G.pointer.down) trailPts.push({ p: p.clone(), t: S.t }); 
      while (trailPts.length && (S.t - trailPts[0].t > 0.18 || !G.pointer.down)) trailPts.shift();
      trailGeo.setFromPoints(trailPts.map((q) => q.p));
      if ((comboT -= dt) <= 0) { if (combo >= 3) { G.toast(`🔥 ${combo}× combo!`, 900); G.gain(0, 4, 0); } combo = 0; }
      for (let i = flying.length - 1; i >= 0; i--) {
        const e = flying[i];
        if (!e.alive) { flying.splice(i, 1); continue; }
        e.vy -= 18 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
        e.inst.object.position.set(e.x, e.y, 0); e.inst.object.rotation.z += e.spin * dt;
        // Swept blade segment vs object circle.
        if (trailPts.length >= 2) {
          const a = trailPts[trailPts.length - 2].p, b = trailPts[trailPts.length - 1].p;
          const c = new THREE.Vector3(e.x, e.y + e.h / 2, 0), ab = b.clone().sub(a), t = THREE.MathUtils.clamp(c.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
          if (ab.length() > 0.15 && a.clone().addScaledVector(ab, t).distanceTo(c) < Math.max(e.w, e.h) * 0.45) {
            flying.splice(i, 1);
            if (e.role === 'enemy') { G.burst(e.x, e.y + e.h / 2, '#ff6b6b', 30, 10); G.sfx('boom'); G.kill(e); G.hurt(); S.shake = 0.6; continue; }
            G.burst(e.x, e.y + e.h / 2, G.W.accent, 16, 7); G.sfx('coin');
            slice(e, ab.normalize()); combo++; comboT = 0.35;
            G.gain(e.x, e.y + e.h / 2, 0);
            continue;
          }
        }
        if (e.y < -8 && e.vy < 0) {
          flying.splice(i, 1); G.kill(e);
          if (e.role === 'pickup') { strikes++; G.toast(`❌ Missed! (${strikes}/3)`, 900); if (strikes % 3 === 0) G.hurt(); }
        }
      }
      for (let i = halves.length - 1; i >= 0; i--) {
        const hh = halves[i];
        hh.vy -= 18 * dt; hh.life -= dt;
        hh.o.position.x += hh.vx * dt; hh.o.position.y += hh.vy * dt; hh.o.rotation.z += hh.spin * dt;
        hh.center.x += hh.vx * dt; hh.center.y += hh.vy * dt;
        hh.plane.setFromNormalAndCoplanarPoint(hh.n.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), hh.o.rotation.z - hh.r0), hh.center);
        if (hh.life <= 0) { scene.remove(hh.o); halves.splice(i, 1); }
      }
    },
    camera() { camera.position.set(0, 2 + S.shakeY, 18); camera.lookAt(0, 2, 0); },
    dispose() { scene.remove(trail); },
  };
}

// ---------- Hopper (Crossy Road): hop forward across lanes of traffic. ----------
export function hopper(G) {
  const { S, hero, scene, camera, ground } = G;
  ground.position.set(0, 0, -60);
  const ROW = 2.4;
  let row = 0, col = 0, best = 0, hopT = 1, from = new THREE.Vector3(), to = new THREE.Vector3(), idle = 0;
  const rows = new Map();
  const road = new THREE.MeshStandardMaterial({ color: '#3b3b46', roughness: 0.9 });
  const makeRow = (r) => {
    if (rows.has(r)) return;
    const busy = r > 1 && Math.random() < 0.62;
    const info = { busy, dir: Math.random() < 0.5 ? 1 : -1, speed: THREE.MathUtils.randFloat(2.5, 5.5) + r * 0.04, t: Math.random() * 2, strip: null };
    if (busy) { const m = new THREE.Mesh(new THREE.PlaneGeometry(60, ROW * 0.96), road); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.03, -r * ROW); m.receiveShadow = true; scene.add(m); info.strip = m; }
    else if (r > 1 && Math.random() < 0.5) { const c = G.add('pickup', THREE.MathUtils.randInt(-4, 4) * ROW, 0.6, -r * ROW); c.row = r; }
    rows.set(r, info);
  };
  for (let r = -2; r < 14; r++) makeRow(r);
  const props = G.ents.filter((e) => e.alive && e.role === 'prop');
  let hi = 0;
  const placeProp = (p) => { p.x = (hi % 2 ? 1 : -1) * THREE.MathUtils.randFloat(12, 18); p.z = -(hi++ % 14) * 4; p.inst.object.position.set(p.x, 0, p.z); p.inst.object.scale.setScalar(0.6); };
  props.forEach(placeProp);
  let last = new Set();
  const pressed = (c) => G.keys.has(c) && !last.has(c);
  const hop = (dr, dc) => {
    if (hopT < 1) return;
    row = Math.max(best - 3, row + dr); col = Math.max(-5, Math.min(5, col + dc));
    from.copy(hero.inst.object.position); to.set(col * ROW, 0, -row * ROW); hopT = 0; idle = 0; G.sfx('jump');
    if (dc) hero.inst.object.rotation.y = dc > 0 ? 0 : Math.PI;
    if (row > best) { best = row; G.gain(to.x, 2, to.z); for (let r = row; r < row + 14; r++) makeRow(r); }
  };
  return {
    hint: '↑ / W / click to hop forward · ← → to sidestep · ↓ to step back',
    placeProp,
    stride: () => 0,
    aims: false,
    click() { hop(1, 0); },
    onGoal() { G.end(true); },
    step(dt) {
      if (pressed('ArrowUp') || pressed('KeyW') || pressed('Space')) hop(1, 0);
      if (pressed('ArrowDown') || pressed('KeyS')) hop(-1, 0);
      if (pressed('ArrowLeft') || pressed('KeyA')) hop(0, -1);
      if (pressed('ArrowRight') || pressed('KeyD')) hop(0, 1);
      last = new Set(G.keys);
      const o = hero.inst.object;
      if (hopT < 1) {
        hopT = Math.min(1, hopT + dt * 7);
        o.position.lerpVectors(from, to, hopT); o.position.y = Math.sin(hopT * Math.PI) * 1.1;
        o.scale.set(1, 1 + Math.sin(hopT * Math.PI) * 0.15, 1);
      } else { o.scale.set(1, 1, 1); idle += dt; }
      hero.x = o.position.x; hero.z = o.position.z; hero.y = o.position.y;
      o.visible = S.hurtT < S.t || Math.floor(S.t * 12) % 2 === 0;
      if (idle > 7) { idle = 0; G.toast('🦅 Too slow!', 1000); G.hurt(); }
      // Traffic.
      for (const [r, info] of rows) {
        if (!info.busy || r < row - 3 || r > row + 12) continue;
        if ((info.t -= dt) <= 0) {
          info.t = THREE.MathUtils.randFloat(1.4, 3.2) / (1 + S.t * 0.01);
          const e = G.add('enemy', -info.dir * 22, 0, -r * ROW); e.row = r; e.dir = info.dir; e.sp = info.speed;
          e.inst.object.rotation.y = info.dir > 0 ? Math.PI : 0; // enemies are drawn facing left
        }
      }
      for (const e of G.ents) {
        if (!e.alive || e === hero || e.role === 'prop') continue;
        if (e.role === 'enemy') {
          e.x += e.dir * e.sp * dt; e.inst.object.position.set(e.x, 0, e.z);
          if (Math.abs(e.x) > 24) { G.kill(e); continue; }
          if (e.row === row && hopT > 0.6 && Math.abs(e.x - hero.x) < (e.w * 0.4 + 0.5)) { G.hurt(); hop(-1, 0); }
        } else if (e.role === 'pickup') {
          e.inst.object.rotation.y += dt * 3;
          if (e.row === row && Math.abs(e.x - hero.x) < 1) G.collect(e);
        }
      }
    },
    camera() {
      const o = hero.inst.object.position;
      camera.position.lerp(new THREE.Vector3(o.x * 0.6 + 3, 11 + S.shakeY, o.z + 9), 0.1);
      camera.lookAt(o.x * 0.6, 0, o.z - 3);
    },
  };
}

GENRES.lanes = lanes; GENRES.slicer = slicer; GENRES.hopper = hopper;

// ---------- FPS range (Polygon Range / Duck Hunt): mouse-look, crosshair, ammo, reload, accuracy. ----------
export function range(G) {
  const { S, hero, scene, camera, renderer } = G;
  hero.inst.object.visible = false; hero.ghost = true;
  G.ground.position.set(0, 0, -30);
  // The range: side walls, back wall, overhead beams, lane lines and distance markers.
  const concrete = new THREE.MeshStandardMaterial({ color: '#4a4f5c', roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: '#5b4128', roughness: 0.8 });
  const env = new THREE.Group(); scene.add(env);
  for (const x of [-11, 11]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1, 7, 70), concrete); w.position.set(x, 3.5, -28); w.receiveShadow = true; env.add(w); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(23, 7, 1), concrete); back.position.set(0, 3.5, -62); env.add(back);
  for (let z = 4; z > -60; z -= 9) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(23, 0.5, 0.6), wood); beam.position.set(0, 7, z); beam.castShadow = true; env.add(beam);
    for (const x of [-10.2, 10.2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), wood); post.position.set(x, 3.5, z); env.add(post); }
  }
  const line = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4 });
  for (const z of [-10, -25, -40]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(20, 0.12), line); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.02, z); env.add(l);
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 64 });
    const g = c.getContext('2d'); g.fillStyle = 'rgba(10,12,20,.8)'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#ffcf3f'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText(`${-z} m`, 64, 44);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
    sign.position.set(9.9, 4.6, z); sign.rotation.y = -Math.PI / 2; env.add(sign);
  }
  // Scenery becomes cover along the lanes.
  const covers = G.ents.filter((e) => e.alive && e.role === 'prop');
  const slots = [];
  covers.forEach((c, i) => {
    if (i >= 8) { c.alive = false; scene.remove(c.inst.object); return; }
    const z = [-10, -25, -40][i % 3] - 1, x = THREE.MathUtils.randFloat(-7.5, 7.5);
    c.x = x; c.z = z; c.inst.object.position.set(x, 0, z); c.inst.object.scale.setScalar(0.65);
    slots.push({ x, z: z - 1.2 });
  });
  const placeProp = (p) => { p.alive = false; scene.remove(p.inst.object); };

  // Mouse-look (pointer lock); without lock the crosshair follows the cursor.
  let yaw = 0, pitch = 0.05, ammo = 12, reloadT = 0, popT = 1.4, birdT = 5;
  const canvas = renderer.domElement;
  const look = (e) => { if (document.pointerLockElement !== canvas) return; yaw = THREE.MathUtils.clamp(yaw - e.movementX * 0.0022, -0.75, 0.75); pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -0.3, 0.45); };
  addEventListener('mousemove', look);
  const lock = () => { if (!S.over && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); };
  canvas.addEventListener('click', lock);
  const reload = () => { if (reloadT > 0 || ammo === 12) return; reloadT = 1.1; $w('wTip', 'Reloading…'); G.sfx('jump'); vm?.classList.add('reloading'); setTimeout(() => vm?.classList.remove('reloading'), 1100); };
  const keyR = (e) => { if (e.code === 'KeyR') reload(); };
  addEventListener('keydown', keyR);
  const $w = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  document.getElementById('wpn').hidden = false;
  // Locked: a centered crosshair. Unlocked: the cursor itself is the crosshair.
  const lockUI = () => { const on = document.pointerLockElement === canvas; document.getElementById('xhair').hidden = !on; document.body.classList.toggle('aiming', !on); };
  document.addEventListener('pointerlockchange', lockUI); lockUI();
  $w('wName', G.spec.hero.name); $w('wAmmo', ammo); $w('wTip', 'R · reload · click to lock aim');

  // The weapon (the F13-drawn hero), held in first person with recoil and a muzzle flash.
  scene.add(camera);
  let gun = null, flashL = null;
  if (G.tpl.hero) {
    gun = new THREE.Group();
    const m = instanceOf(G);
    m.position.y = -G.tpl.hero.height / 2;
    gun.add(m);
    // FPS view model: F13 draws the weapon in profile (barrel to the right); turn it to point INTO the screen,
    // held low on the right and angled slightly inward so its side and length read in 3D.
    m.rotation.y = Math.PI / 2 - 0.4;
    m.rotation.z = 0.06;
    gun.position.set(0.62, -0.42, -0.85);
    gun.scale.setScalar(Math.min(0.75, 1.7 / Math.max(0.1, G.tpl.hero.width)));
    camera.add(gun);
    flashL = new THREE.PointLight(G.W.accent, 0, 6); flashL.position.set(0.6, -0.3, -1.6); camera.add(flashL);
  }
  // Real FPS weapon: a Gemini-rendered first-person view model, keyed out of its green background.
  let vm = null;
  (async () => {
    try {
      const r = await fetch('/api/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'viewmodel', subject: `a ${G.spec.hero.name.toLowerCase()} (${G.spec.hero.prompt.split(',')[0]})` }) }).then((x) => x.json());
      if (!r.url) return;
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = r.url; });
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const R = px[i], Gc = px[i + 1], B = px[i + 2];
        const green = Gc - Math.max(R, B);
        if (green > 60) px[i + 3] = 0;
        else if (green > 20) { px[i + 3] = Math.round(255 * (1 - (green - 20) / 40)); px[i + 1] = Math.max(R, B); } // soft edge + despill
      }
      g.putImageData(d, 0, 0);
      if (S.over || !document.getElementById('stage')) return;
      vm = document.createElement('img');
      vm.className = 'viewmodel'; vm.src = c.toDataURL('image/png');
      document.getElementById('stage').appendChild(vm);
      if (gun) gun.visible = false;
    } catch {}
  })();
  const incoming = [];
  const ray = new THREE.Raycaster();
  const aimNdc = () => (document.pointerLockElement === canvas ? new THREE.Vector2(0, 0) : G.pointer.ndc);
  const pop = () => {
    const free = slots.length ? slots : [{ x: THREE.MathUtils.randFloat(-7, 7), z: -THREE.MathUtils.randFloat(12, 40) }];
    const sl = free[Math.floor(Math.random() * free.length)];
    const e = G.add('enemy', sl.x + THREE.MathUtils.randFloat(-1.5, 1.5), -3, sl.z);
    Object.assign(e, { phase: 'up', t: 0, hold: Math.max(1.4, 3.2 - S.t * 0.02), strafe: (Math.random() < 0.5 ? -1 : 1) * THREE.MathUtils.randFloat(0.8, 2.2), hp: 1 });
  };
  return {
    hint: 'Click to lock aim · mouse to look · click to fire · R to reload',
    stride: () => 0.6,
    aims: true,
    placeProp,
    onGoal() {
      const b = G.add('enemy', 0, 12, -28);
      Object.assign(b, { boss: true, big: 2.6, hp: 18, maxHp: 18, phase: 'boss', t: 0 });
      b.inst.object.scale.setScalar(b.big); b.w *= b.big; b.h *= b.big;
      G.bossUI(b);
    },
    click() {
      if (S.over) return;
      if (reloadT > 0) return;
      if (ammo <= 0) { reload(); return; }
      ammo--; $w('wAmmo', ammo); S.shots++; G.sfx('shoot');
      if (gun) { gun.position.z = -0.6; gun.rotation.x = 0.16; }
      if (vm) { vm.classList.remove('kick'); void vm.offsetWidth; vm.classList.add('kick'); }
      if (flashL) flashL.intensity = 6;
      ray.setFromCamera(aimNdc(), camera);
      const targets = G.ents.filter((e) => e.alive && (e.role === 'enemy' || e.role === 'pickup') && e.phase !== 'down');
      const hits = ray.intersectObjects(targets.map((e) => e.inst.object), true);
      if (ammo === 0) reload();
      if (!hits.length) { G.hudUpdate(); return; }
      const o = hits[0].object;
      const e = targets.find((t) => { let n = o; while (n) { if (n === t.inst.object) return true; n = n.parent; } return false; });
      if (!e) return;
      S.hits++;
      const p = hits[0].point;
      G.burst(p.x, p.y, G.W.accent, 18, 7, p.z);
      const shot = G.makeShot('shot', p.x, p.y, p.z); setTimeout(() => scene.remove(shot), 90);
      if (e.role === 'pickup') { G.collect(e); return; }
      G.flash(e);
      if (e.boss) { G.bossHit(e); G.hudUpdate(); return; }
      e.phase = 'down'; e.t = 0;
      G.sfx('boom');
      G.toast(`${Math.round(-e.z + 6)} m hit!`, 600);
      G.gain(p.x, p.y, p.z);
    },
    step(dt) {
      if (reloadT > 0 && (reloadT -= dt) <= 0) { ammo = 12; $w('wAmmo', ammo); $w('wTip', 'R · reload'); }
      if (gun) { gun.position.z += (-0.85 - gun.position.z) * dt * 10; gun.rotation.x *= 1 - dt * 10; gun.position.y = -0.42 + (reloadT > 0 ? -0.35 * Math.sin((reloadT / 1.1) * Math.PI) : 0) + Math.sin(S.t * 2) * 0.006; }
      if (flashL) flashL.intensity *= 1 - dt * 18;
      for (let i = incoming.length - 1; i >= 0; i--) {
        const f = incoming[i], u = f.userData;
        u.t += dt * 1.1;
        f.position.lerpVectors(u.from, camera.position.clone().add(new THREE.Vector3(0, -0.2, -0.6)), Math.min(1, u.t));
        if (u.t >= 1) { G.hurt(); G.banner('You were hit!', 700); scene.remove(f); incoming.splice(i, 1); }
      }
      if ((popT -= dt) <= 0) { popT = Math.max(0.5, 1.3 - S.t * 0.01) * (S.boss ? 1.8 : 1); pop(); }
      if ((birdT -= dt) <= 0) { birdT = 7; const b = G.add('pickup', -12, THREE.MathUtils.randFloat(4, 5.5), -18); b.fly = true; }
      for (const e of G.ents) {
        if (!e.alive || e === hero || e.role === 'prop') continue;
        if (e.fly) { e.x += 4 * dt; e.inst.object.rotation.y += dt * 3; if (e.x > 12) G.kill(e); }
        else if (e.phase === 'boss') {
          e.t += dt; e.y += (1 - e.y) * dt * 1.5; e.x = Math.sin(e.t * 0.7) * 5;
          if (Math.floor(e.t / 2.6) !== Math.floor((e.t - dt) / 2.6)) for (let k = 0; k < 3; k++) {
            const f = G.makeShot('foe', e.x + (k - 1) * 1.5, e.y + e.h * 0.5, e.z + 1); f.userData = { t: -k * 0.15, from: f.position.clone() }; incoming.push(f);
          }
        } else if (e.phase) {
          e.t += dt;
          if (e.phase === 'up') { e.y += (0 - e.y) * dt * 10; if (e.t > 0.3) { e.phase = 'hold'; e.t = 0; } }
          else if (e.phase === 'hold') {
            e.x = THREE.MathUtils.clamp(e.x + e.strafe * dt, -8.5, 8.5);
            if (Math.abs(e.x) >= 8.5) e.strafe *= -1;
            if (e.t > e.hold) {
              const f = G.makeShot('foe', e.x, e.y + e.h * 0.55, e.z + 0.5);
              f.userData = { t: 0, from: f.position.clone() };
              incoming.push(f); e.phase = 'down'; e.t = 0; G.sfx('shoot');
            }
          } else if (e.phase === 'down') { e.y -= dt * 12; if (e.y < -4) G.kill(e); }
        }
        e.inst.object.position.set(e.x, e.y, e.z);
      }
    },
    camera() {
      if (vm) vm.style.translate = `${-yaw * 40 + Math.sin(S.t * 1.8) * 3}px ${pitch * 30 + Math.abs(Math.sin(S.t * 1.8)) * 4}px`;
      if (document.pointerLockElement !== canvas) { const n = G.pointer.ndc; yaw += (-n.x * 0.35 - yaw) * 0.08; pitch += (n.y * 0.2 + 0.05 - pitch) * 0.08; }
      camera.position.set(0, 1.7 + S.shakeY, 6);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    },
    dispose() {
      removeEventListener('mousemove', look); removeEventListener('keydown', keyR);
      canvas.removeEventListener('click', lock);
      if (document.pointerLockElement) document.exitPointerLock();
      if (gun) camera.remove(gun); if (flashL) camera.remove(flashL);
      vm?.remove();
      scene.remove(env);
      document.getElementById('wpn').hidden = true; document.getElementById('xhair').hidden = true;
      document.removeEventListener('pointerlockchange', lockUI); document.body.classList.remove('aiming');
    },
  };
}
function instanceOf(G) { const m = skeletonClone(G.hero.inst.object); m.visible = true; m.traverse((o) => (o.visible = true)); return m; }

GENRES.gallery = range; GENRES.range = range;
