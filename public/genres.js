// Extra game types built on the shared Spawn world (sky, lights, F13 3D models, bursts, HUD).
// Each returns { step(dt), camera(dt), click?(ndc), onGoal?(), hint, stride? }.
import * as THREE from 'three';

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
  const gun = G.tpl.hero ? (() => { const g = new THREE.Group(); const m = G.hero.inst.object.clone(true); m.visible = true; m.position.y = -G.tpl.hero.height / 2; g.add(m); g.position.set(2.1, -1.5, -4.2); g.rotation.y = -0.35; g.scale.setScalar(0.75); camera.add(g); return g; })() : null;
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
