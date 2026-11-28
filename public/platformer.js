// Questlab platformer: a Mario-style level built from a lesson. Phaser 3 (global, loaded from the CDN) does the physics;
// F13 draws the hero, enemies, boss, attack and pickup. Gates block the road: head-butt the block with the right answer.
/* global Phaser */

const VW = 960, VH = 540, T = 48, GROUND = VH - T * 2;
const SPEED = 330, ACCEL = 2400, JUMP = 840, GRAV = 1900;

// Turn a lesson challenge into 2-4 answer blocks (number answers get plausible near-misses).
function blocksFor(ch) {
  if (ch.type === 'choice') return ch.options.map((o, j) => ({ text: o, right: j === ch.answer }));
  if (ch.type === 'truefalse') return [{ text: 'True', right: ch.answer === true }, { text: 'False', right: ch.answer === false }];
  if (ch.type === 'number' || ch.type === 'launch') {
    const a = ch.answer, unit = ch.unit || '', step = Math.max(1, Math.round(Math.abs(a) * 0.25)) * (Number.isInteger(a) ? 1 : 0.5);
    const cand = [a + step, a - step, a * 2, a + step * 2, Math.round(a / 2), a + 1, a - 1].filter((x) => x !== a && (a < 0 || x >= 0));
    const pick = [...new Set(cand.map((x) => +x.toFixed(2)))].sort(() => Math.random() - 0.5).slice(0, 3);
    return [a, ...pick].map((x) => ({ text: `${x}${unit}`, right: x === a }));
  }
  return null;
}
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

/**
 * mount(parent, { L, art, onAnswer(i, ok), onEnd(won, stats), say, sfx }) → { destroy }
 * art: { hero, shot, g0.., boss, pickup } sprite sheets from rig ({ img, frames, fw, fh }), backdrop image.
 */
export function mount(parent, opts) {
  const { L, art } = opts;
  const order = L.challenges.map((c, i) => [c, i]).filter(([c]) => blocksFor(c));
  const stats = { coins: 0, xp: 0, hearts: 5, missed: [] };

  class Level extends Phaser.Scene {
    constructor() { super('level'); }
    create() {
      const S = this;
      S.physics.world.gravity.y = GRAV;
      // Textures: F13 sheets → Phaser spritesheets; tiles, coins and blocks are drawn here.
      const sheet = (key) => { const a = art[key]; if (a && !S.textures.exists(key)) S.textures.addSpriteSheet(key, a.img, { frameWidth: a.fw, frameHeight: a.fh }); return a; };
      for (const k of Object.keys(art)) if (art[k]?.img && k !== 'backdrop') sheet(k);
      const gr = S.make.graphics({ add: false });
      const ground = Phaser.Display.Color.HexStringToColor(L.ground || '#6b4f2a').color;
      gr.fillStyle(0x000000, 0.25).fillRect(0, 0, T, T); gr.fillStyle(ground).fillRect(2, 2, T - 4, T - 4);
      gr.fillStyle(0xffffff, 0.08).fillRect(6, 6, T - 12, 6); gr.generateTexture('dirt', T, T); gr.clear();
      gr.fillStyle(ground).fillRect(0, 0, T, T); gr.fillStyle(0x4ade80).fillRect(0, 0, T, 14); gr.fillStyle(0x22a855).fillRect(0, 12, T, 4);
      gr.fillStyle(0x000000, 0.15).fillRect(0, T - 3, T, 3); gr.generateTexture('grass', T, T); gr.clear();
      gr.fillStyle(0x8a5a2b).fillRoundedRect(0, 0, T, T, 6); gr.fillStyle(0xb57a3c).fillRoundedRect(3, 3, T - 6, T - 6, 5);
      gr.lineStyle(3, 0x6e4520).strokeRect(8, 8, T - 16, T - 16); gr.generateTexture('brick', T, T); gr.clear();
      gr.fillStyle(0xffd43b).fillCircle(14, 14, 13); gr.fillStyle(0xfff3b0).fillCircle(10, 10, 5); gr.lineStyle(2, 0xc99a00).strokeCircle(14, 14, 12); gr.generateTexture('coin', 28, 28); gr.clear();
      gr.fillStyle(0xffffff).fillCircle(4, 4, 4); gr.generateTexture('dot', 8, 8); gr.destroy();

      // Painted backdrop, parallax.
      const worldW = 900 + order.length * 1500 + 1400;
      S.physics.world.setBounds(0, -400, worldW, VH + 800);
      S.cameras.main.setBounds(0, 0, worldW, VH);
      if (art.backdrop) {
        if (!S.textures.exists('bg')) S.textures.addImage('bg', art.backdrop);
        const k = (GROUND + 60) / art.backdrop.height;
        S.bg = S.add.tileSprite(0, 0, VW / k, art.backdrop.height, 'bg').setOrigin(0).setScale(k).setScrollFactor(0);
      } else S.cameras.main.setBackgroundColor(L.sky?.bottom || '#5a7bb5');

      S.solids = S.physics.add.staticGroup();
      S.coins = S.physics.add.staticGroup();
      S.blocks = S.physics.add.staticGroup();
      S.enemies = S.physics.add.group();
      S.shots = S.physics.add.group({ allowGravity: false });
      S.pickups = S.physics.add.staticGroup();
      const tile = (x, y, key = 'dirt') => S.solids.create(x + T / 2, y + T / 2, key);
      const groundRun = (x0, x1) => { for (let x = x0; x < x1; x += T) { tile(x, GROUND, 'grass'); tile(x, GROUND + T, 'dirt'); } };
      const platform = (x, y, n) => { for (let i = 0; i < n; i++) tile(x + i * T, y, 'brick'); };
      const coinRow = (x, y, n) => { for (let i = 0; i < n; i++) S.coins.create(x + i * 40, y, 'coin'); };

      // Level: a run-up, then one section per challenge (platforms, coins, enemies, a gap, a gate), then the boss arena.
      let x = 0;
      groundRun(0, 900); coinRow(380, GROUND - 60, 6); platform(560, GROUND - 150, 3); S.pickups.create(560 + T * 1.5, GROUND - 150 - 40, 'pickup').setDisplaySize(44, 44).refreshBody();
      x = 900;
      S.gates = [];
      order.forEach(([ch, i], k) => {
        const gap = k > 0 ? T * 2 : 0;
        groundRun(x, x + 520); x += 520 + gap;
        groundRun(x, x + 980);
        platform(x + 60, GROUND - 160, 3); coinRow(x + 70, GROUND - 210, 3);
        if (k % 2 === 0) platform(x + 300, GROUND - 260, 2);
        this.enemy(x + 380, 'g' + (k % L.guardians.length));
        // The gate: a wall of bricks with answer blocks floating before it.
        const gx = x + 900;
        const wall = [];
        for (let r = 1; r <= 5; r++) wall.push(tile(gx, GROUND - r * T, 'brick'));
        const opts = shuffle(blocksFor(ch));
        const bw = (t) => Math.max(110, Math.min(240, 24 + t.length * 11));
        const widths = opts.map((o) => bw(o.text)), total = widths.reduce((a, b) => a + b, 0) + (opts.length - 1) * 26;
        let bx = gx - 60 - total;
        const gate = { ch, i, k, wall, blocks: [], x0: bx - 200, x: gx, open: false, tries: 0 };
        opts.forEach((o, n) => {
          const w = widths[n];
          const b = S.add.rectangle(bx + w / 2, GROUND - 190, w, 54, 0xffd43b).setStrokeStyle(4, 0x8a5a00);
          S.physics.add.existing(b, true);
          S.blocks.add(b);
          const label = S.add.text(b.x, b.y, o.text, { fontFamily: 'Bricolage Grotesque, sans-serif', fontSize: '20px', fontStyle: '800', color: '#2a1d00', align: 'center', wordWrap: { width: w - 14 } }).setOrigin(0.5);
          Object.assign(b, { gate, right: o.right, label, used: false, text: o.text });
          gate.blocks.push(b);
          bx += w + 26;
        });
        S.gates.push(gate);
        x += 980;
      });
      // Boss arena.
      groundRun(x, x + 1400);
      S.arena = { x0: x, x1: x + 1400 };
      S.flagX = x + 1300;
      this.bossX = x + 900;

      // Hero.
      const H = art.hero;
      S.hero = S.physics.add.sprite(140, GROUND - 120, 'hero', 0);
      this.fit(S.hero, 92, 0.42);
      S.hero.setCollideWorldBounds(false).setMaxVelocity(SPEED, 1400).setDragX(2200);
      S.anims.create({ key: 'run', frames: S.anims.generateFrameNumbers('hero', { start: 0, end: (H?.frames || 1) - 1 }), frameRate: 14, repeat: -1 });
      for (let g = 0; g < L.guardians.length; g++) if (S.textures.exists('g' + g)) S.anims.create({ key: 'walk' + g, frames: S.anims.generateFrameNumbers('g' + g, { start: 0, end: (art['g' + g]?.frames || 1) - 1 }), frameRate: 8, repeat: -1 });
      if (S.textures.exists('boss')) S.anims.create({ key: 'bosswalk', frames: S.anims.generateFrameNumbers('boss', { start: 0, end: (art.boss?.frames || 1) - 1 }), frameRate: 6, repeat: -1 });
      S.cameras.main.startFollow(S.hero, true, 0.12, 0.12, -120, 60);

      S.physics.add.collider(S.hero, S.solids);
      S.physics.add.collider(S.enemies, S.solids);
      S.physics.add.collider(S.hero, S.blocks, (h, b) => { if (h.body.touching.up && b.body.touching.down) this.hit(b); });
      S.physics.add.collider(S.enemies, S.blocks);
      S.physics.add.overlap(S.hero, S.coins, (h, c) => { c.destroy(); stats.coins++; stats.xp += 10; opts.sfx?.('coin'); this.hud(); });
      S.physics.add.overlap(S.hero, S.pickups, (h, p) => { p.destroy(); stats.hearts = Math.min(5, stats.hearts + 1); opts.sfx?.('coin'); this.pop(p.x, p.y - 30, `${L.pickup.name}: +1 ❤️`, '#4ade80'); this.hud(); });
      S.physics.add.overlap(S.hero, S.enemies, (h, e) => this.touch(e));
      S.physics.add.overlap(S.shots, S.enemies, (s, e) => { s.destroy(); this.kill(e, true); });
      S.physics.add.collider(S.shots, S.solids, (s) => s.destroy());

      // Input: arrows/WASD + Space/W/Up to jump, F/X/click to throw.
      S.keys = S.input.keyboard.addKeys('LEFT,RIGHT,UP,A,D,W,SPACE,F,X,Z');
      S.input.on('pointerdown', (p) => { if (!touch.active) this.throw(); });
      S.coyote = 0; S.buffer = 0; S.inv = 0; S.cool = 0;

      // HUD.
      const font = { fontFamily: 'Bricolage Grotesque, sans-serif', fontStyle: '800' };
      S.hudText = S.add.text(16, 12, '', { ...font, fontSize: '22px', color: '#fff', stroke: '#000', strokeThickness: 5 }).setScrollFactor(0).setDepth(10);
      S.qbox = S.add.rectangle(VW / 2, 70, VW - 220, 92, 0x111111, 0.86).setStrokeStyle(3, 0xffd43b).setScrollFactor(0).setDepth(10).setVisible(false);
      S.qtext = S.add.text(VW / 2, 70, '', { ...font, fontSize: '22px', color: '#fff', align: 'center', wordWrap: { width: VW - 260 } }).setOrigin(0.5).setScrollFactor(0).setDepth(11).setVisible(false);
      S.tip = S.add.text(VW / 2, VH - 26, '← → move · Space jump · F throw · head-butt the right answer!', { ...font, fontSize: '16px', color: '#fff', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setScrollFactor(0).setDepth(10);
      S.time.delayedCall(6000, () => S.tweens.add({ targets: S.tip, alpha: 0, duration: 800 }));
      this.hud();
      opts.say?.(L.intro);
    }

    // Size a rig sprite to a display height, with a body that matches the drawing (rig frames leave ~9% under the feet).
    fit(s, height, bodyW = 0.5) {
      const fh = s.frame.realHeight, fw = s.frame.realWidth;
      s.setScale(height / fh);
      s.body.setSize(fw * bodyW, fh * 0.78).setOffset(fw * (1 - bodyW) / 2, fh * (1 - 0.085 - 0.78));
    }
    enemy(x, key, boss = false) {
      const S = this;
      const e = S.enemies.create(x, GROUND - 100, S.textures.exists(key) ? key : 'coin', 0);
      this.fit(e, boss ? 170 : 78, 0.6);
      const g = key.replace(/\D/g, '');
      if (boss) e.play('bosswalk'); else if (S.anims.exists('walk' + g)) e.play('walk' + g);
      e.dir = -1; e.home = x; e.range = boss ? 360 : 150; e.speed = boss ? 120 : 70 + Math.random() * 40; e.boss = boss;
      return e;
    }
    touch(e) {
      const S = this, h = S.hero;
      if (!e.active || e.dying) return;
      const stomp = h.body.velocity.y > 50 && h.body.bottom < e.body.top + 22;
      if (stomp) {
        h.setVelocityY(-JUMP * 0.65);
        if (e.boss) return this.stompBoss(e);
        return this.kill(e, false);
      }
      if (S.inv > 0) return;
      this.hurt(e.x < h.x ? 1 : -1);
    }
    hurt(dir) {
      const S = this;
      stats.hearts--; S.inv = 1.4; opts.sfx?.('hit');
      S.hero.setVelocity(dir * 380, -420);
      S.cameras.main.shake(180, 0.008);
      this.pop(S.hero.x, S.hero.y - 70, '−1 ❤️', '#ff6b6b');
      this.hud();
      if (stats.hearts <= 0) this.finish(false);
    }
    kill(e, shot) {
      const S = this;
      if (e.dying) return;
      if (e.boss) { if (shot) this.pop(e.x, e.y - 120, 'Answer to break the shield!', '#ffd43b'); return; }
      e.dying = true; e.body.enable = false; opts.sfx?.('hit');
      stats.xp += 50; this.pop(e.x, e.y - 60, '+50', '#ffd43b');
      S.tweens.add({ targets: e, scaleY: e.scaleY * 0.3, alpha: 0, angle: shot ? 180 : 0, duration: 350, onComplete: () => e.destroy() });
      this.burst(e.x, e.y, 0xffffff);
      this.hud();
    }
    throw() {
      const S = this;
      if (S.cool > 0 || S.over || !S.textures.exists('shot')) return;
      S.cool = 0.35;
      const dir = S.hero.flipX ? -1 : 1;
      const s = S.shots.create(S.hero.x + dir * 40, S.hero.y - 10, 'shot', 0);
      s.setScale(40 / s.frame.realHeight).setFlipX(dir < 0).setVelocityX(dir * 720);
      s.body.setSize(s.frame.realWidth * 0.6, s.frame.realHeight * 0.6);
      S.time.delayedCall(900, () => s.destroy());
      opts.sfx?.('coin');
    }
    // Head-butting an answer block.
    hit(b) {
      const S = this, gate = b.gate;
      if (b.used || gate.open || S.over) return;
      b.used = true;
      S.tweens.add({ targets: [b, b.label], y: '-=12', yoyo: true, duration: 90 });
      const first = gate.tries++ === 0;
      if (b.right) {
        b.setFillStyle(0x4ade80).setStrokeStyle(4, 0x166534);
        gate.open = true;
        const gain = first ? 150 : 60; stats.xp += gain;
        opts.sfx?.('right');
        this.pop(b.x, b.y - 50, first ? `Correct! +${gain}` : `+${gain}`, '#4ade80');
        for (let n = 0; n < 5; n++) S.time.delayedCall(n * 70, () => this.coinPop(b.x + (n - 2) * 16, b.y - 30));
        opts.onAnswer?.(gate.i, true, first);
        this.explain(gate, true);
        if (gate.boss) return this.shieldDown(gate);
        for (const w of gate.wall) S.tweens.add({ targets: w, y: w.y + T * 6, alpha: 0, duration: 600, ease: 'Quad.easeIn', onComplete: () => { w.body.enable = false; } });
        for (const o of gate.blocks) if (o !== b) S.tweens.add({ targets: [o, o.label], alpha: 0.3, duration: 300 });
      } else {
        b.setFillStyle(0xff6b6b).setStrokeStyle(4, 0x7a1f1f);
        opts.sfx?.('wrong');
        if (first && !stats.missed.includes(gate.i)) stats.missed.push(gate.i);
        opts.onAnswer?.(gate.i, false, first);
        this.explain(gate, false);
        // A wrong block releases an enemy.
        const e = this.enemy(b.x, 'g' + (gate.k % L.guardians.length));
        e.y = b.y - 70; e.setVelocityY(-300);
      }
      this.hud();
    }
    explain(gate, ok) {
      const S = this;
      const ch = gate.ch;
      S.qtext.setText(ok ? `✅ ${ch.explain}` : `❌ Not that one! Try another block.`);
      S.qbox.setStrokeStyle(3, ok ? 0x4ade80 : 0xff6b6b);
      if (!ok && gate.tries === 1) opts.say?.(ch.explain);
      S.time.delayedCall(ok ? 4200 : 1800, () => { if (S.activeGate === gate) { S.activeGate = null; } });
    }
    coinPop(x, y) {
      const S = this, c = S.add.image(x, y, 'coin');
      S.tweens.add({ targets: c, y: y - 70, alpha: 0, duration: 500, onComplete: () => c.destroy() });
      stats.coins++;
    }
    pop(x, y, text, color) {
      const S = this, t = S.add.text(x, y, text, { fontFamily: 'Bricolage Grotesque, sans-serif', fontStyle: '800', fontSize: '24px', color, stroke: '#000', strokeThickness: 5 }).setOrigin(0.5).setDepth(9);
      S.tweens.add({ targets: t, y: y - 60, alpha: 0, duration: 1200, onComplete: () => t.destroy() });
    }
    burst(x, y, tint) {
      const S = this;
      const p = S.add.particles(x, y, 'dot', { speed: { min: 120, max: 360 }, lifespan: 500, quantity: 18, scale: { start: 1.2, end: 0 }, tint, emitting: false });
      p.explode(18); S.time.delayedCall(700, () => p.destroy());
    }
    hud() {
      const S = this;
      S.hudText?.setText(`${'❤️'.repeat(Math.max(0, stats.hearts))}   🪙 ${stats.coins}   ⭐ ${stats.xp}`);
    }

    // Boss: answer blocks drop its shield, then a stomp hurts it. Missed questions come back here.
    startBoss() {
      const S = this;
      S.bossOn = true;
      const queue = [...stats.missed.slice(0, 3)];
      const last = order[order.length - 1]?.[1];
      if (!queue.length && last != null) queue.push(last);
      S.bossQueue = queue.map((i) => [L.challenges[i], i]);
      S.boss = this.enemy(this.bossX, 'boss', true);
      S.boss.hp = S.boss.max = S.bossQueue.length;
      S.boss.shield = S.add.circle(S.boss.x, S.boss.y, 110, 0x66ccff, 0.25).setStrokeStyle(4, 0x99ddff).setDepth(5);
      S.bossBar = S.add.rectangle(VW / 2, VH - 60, 300, 14, 0xff3d7f).setScrollFactor(0).setDepth(10);
      S.add.rectangle(VW / 2, VH - 60, 306, 20).setStrokeStyle(3, 0xffffff).setScrollFactor(0).setDepth(10);
      S.add.text(VW / 2, VH - 86, L.boss.name, { fontFamily: 'Bricolage Grotesque, sans-serif', fontStyle: '800', fontSize: '18px', color: '#fff', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setScrollFactor(0).setDepth(10);
      S.cameras.main.shake(300, 0.006);
      this.pop(S.hero.x + 200, GROUND - 260, `${L.boss.name}!`, '#ff3d7f');
      this.bossQuestion();
    }
    bossQuestion() {
      const S = this;
      const [ch, i] = S.bossQueue[0];
      const opts2 = shuffle(blocksFor(ch));
      const gate = { ch, i, k: 0, wall: [], blocks: [], boss: true, open: false, tries: 0, x: S.arena.x0 + 700 };
      const w = 150, total = opts2.length * w + (opts2.length - 1) * 30;
      let bx = S.arena.x0 + 260;
      for (const o of opts2) {
        const b = S.add.rectangle(bx + w / 2, GROUND - 190, w, 54, 0xffd43b).setStrokeStyle(4, 0x8a5a00);
        S.physics.add.existing(b, true); S.blocks.add(b);
        const label = S.add.text(b.x, b.y, o.text, { fontFamily: 'Bricolage Grotesque, sans-serif', fontSize: '18px', fontStyle: '800', color: '#2a1d00', align: 'center', wordWrap: { width: w - 12 } }).setOrigin(0.5);
        Object.assign(b, { gate, right: o.right, label, used: false });
        gate.blocks.push(b); bx += w + 30;
      }
      void total;
      S.bossGate = gate; S.activeGate = gate;
    }
    shieldDown(gate) {
      const S = this;
      S.boss.shield.setVisible(false); S.boss.open = true;
      this.pop(S.boss.x, S.boss.y - 140, 'Shield down! Stomp it!', '#ffd43b');
      S.time.delayedCall(250, () => { for (const b of gate.blocks) { b.label.destroy(); b.destroy(); } });
    }
    stompBoss(e) {
      const S = this;
      if (!e.open) { this.pop(e.x, e.y - 140, 'Shielded! Answer first', '#99ddff'); return; }
      e.open = false; e.hp--; opts.sfx?.('hit'); this.burst(e.x, e.y - 40, 0xff3d7f);
      S.cameras.main.shake(200, 0.01);
      S.bossBar.width = 300 * Math.max(0, e.hp / e.max);
      S.bossQueue.shift();
      if (e.hp <= 0) {
        e.dying = true; e.body.enable = false; e.shield.destroy();
        S.tweens.add({ targets: e, angle: 90, alpha: 0, y: e.y + 60, duration: 900 });
        stats.xp += 300;
        return S.time.delayedCall(1100, () => this.finish(true));
      }
      e.shield.setVisible(true);
      this.bossQuestion();
    }
    finish(won) {
      const S = this;
      if (S.over) return;
      S.over = true;
      S.physics.pause();
      opts.sfx?.(won ? 'win' : 'wrong');
      if (won) opts.say?.(L.outro);
      S.time.delayedCall(600, () => opts.onEnd?.(won, stats, order.map(([, i]) => i)));
    }

    update(_, ms) {
      const S = this, dt = ms / 1000, h = S.hero, k = S.keys;
      if (S.over || !h) return;
      const left = k.LEFT.isDown || k.A.isDown || touch.left, right = k.RIGHT.isDown || k.D.isDown || touch.right;
      const jumpHeld = k.SPACE.isDown || k.UP.isDown || k.W.isDown || touch.jump;
      const jumpPressed = Phaser.Input.Keyboard.JustDown(k.SPACE) || Phaser.Input.Keyboard.JustDown(k.UP) || Phaser.Input.Keyboard.JustDown(k.W) || touch.jumpPressed;
      touch.jumpPressed = false;
      if (Phaser.Input.Keyboard.JustDown(k.F) || Phaser.Input.Keyboard.JustDown(k.X) || Phaser.Input.Keyboard.JustDown(k.Z) || touch.throwPressed) { touch.throwPressed = false; this.throw(); }
      // Run with acceleration; jump with coyote time, a jump buffer and variable height (release early = short hop).
      h.setAccelerationX(left ? -ACCEL : right ? ACCEL : 0);
      if (left) h.setFlipX(true); else if (right) h.setFlipX(false);
      const onGround = h.body.blocked.down || h.body.touching.down;
      S.coyote = onGround ? 0.1 : S.coyote - dt;
      S.buffer = jumpPressed ? 0.12 : S.buffer - dt;
      if (S.buffer > 0 && S.coyote > 0) { h.setVelocityY(-JUMP); S.buffer = 0; S.coyote = 0; opts.sfx?.('jump'); }
      if (!jumpHeld && h.body.velocity.y < -260) h.setVelocityY(h.body.velocity.y * 0.55);
      if (onGround && Math.abs(h.body.velocity.x) > 30) { if (h.anims.currentAnim?.key !== 'run' || !h.anims.isPlaying) h.play('run'); }
      else { h.anims.stop(); h.setFrame(onGround ? 0 : 2); }
      S.inv = Math.max(0, S.inv - dt); S.cool = Math.max(0, S.cool - dt);
      h.setAlpha(S.inv > 0 && Math.floor(S.inv * 12) % 2 ? 0.35 : 1);
      if (h.y > VH + 120) { this.hurt(0); if (!S.over) { h.setPosition(Math.max(140, h.x - 260), GROUND - 200); h.setVelocity(0, 0); } }
      if (S.bg) S.bg.tilePositionX = S.cameras.main.scrollX * 0.25 / S.bg.scaleX;
      // Enemies patrol around home and turn at edges.
      for (const e of S.enemies.getChildren()) {
        if (e.dying || !e.body) continue;
        if (e.x < e.home - e.range) e.dir = 1; else if (e.x > e.home + e.range) e.dir = -1;
        if (e.body.blocked.left) e.dir = 1; else if (e.body.blocked.right) e.dir = -1;
        e.setVelocityX(e.dir * e.speed); e.setFlipX(e.dir > 0);
        if (e.shield) e.shield.setPosition(e.x, e.y - 20);
        if (e.y > VH + 200) e.destroy();
      }
      // The question for the gate ahead shows when you get near it.
      if (!S.bossOn) {
        const g = S.gates.find((q) => !q.open && h.x > q.x0 - 300 && h.x < q.x + 60);
        if (g && S.activeGate !== g) { S.activeGate = g; S.qtext.setText(`❓ ${g.ch.q}`); S.qbox.setStrokeStyle(3, 0xffd43b); }
        if (h.x > S.arena.x0 + 80) this.startBoss();
      } else if (S.bossGate && S.activeGate === null && !S.boss.open) { S.activeGate = S.bossGate; }
      if (S.bossOn && S.bossGate && !S.bossGate.open && S.qtext.text.startsWith('❓') === false && S.activeGate === S.bossGate && !S.bossGate.shown) { S.bossGate.shown = true; S.qtext.setText(`❓ ${S.bossGate.ch.q}`); S.qbox.setStrokeStyle(3, 0xff3d7f); }
      const show = !!S.activeGate || (S.qtext.text.startsWith('✅') || S.qtext.text.startsWith('❌'));
      S.qbox.setVisible(show); S.qtext.setVisible(show);
      if (S.activeGate) { const b = S.qtext.getBounds(); S.qbox.height = Math.max(70, b.height + 26); }
      // Can't walk past a closed gate (the wall does that); in the arena, the flag ends the level only after the boss.
      if (S.bossOn && h.x > S.flagX && S.boss?.hp <= 0) this.finish(true);
    }
  }

  // Touch controls for phones/tablets.
  const touch = { active: matchMedia('(pointer: coarse)').matches, left: false, right: false, jump: false, jumpPressed: false, throwPressed: false };
  let pad = null;
  if (touch.active) {
    pad = document.createElement('div');
    pad.className = 'pad';
    const btn = (label, cls, down, up) => { const b = document.createElement('button'); b.textContent = label; b.className = cls; b.onpointerdown = (e) => { e.preventDefault(); down(); }; b.onpointerup = b.onpointerleave = up || (() => {}); pad.append(b); };
    btn('◀', 'l', () => (touch.left = true), () => (touch.left = false));
    btn('▶', 'r', () => (touch.right = true), () => (touch.right = false));
    btn('✦', 't', () => (touch.throwPressed = true));
    btn('⤒', 'j', () => { touch.jump = true; touch.jumpPressed = true; }, () => (touch.jump = false));
    parent.append(pad);
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO, parent, width: VW, height: VH, backgroundColor: '#000000',
    physics: { default: 'arcade', arcade: { debug: false } },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: Level, render: { pixelArt: false, antialias: true },
  });
  return { game, destroy: () => { game.destroy(true); pad?.remove(); } };
}
