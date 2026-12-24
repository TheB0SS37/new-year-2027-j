/* Fruit slicing with the new knife.

   const game = fruitGame({ canvas, knife, onTick, onEnd, calm })
   game.start() plays a round, game.stop() ends it early.
   onTick(score, secondsLeft) runs when either changes; onEnd(score) when time is up. */
function fruitGame({ canvas, knife, onTick, onEnd, calm = false }) {
  const ROUND = 45;                 // seconds
  const TAU = Math.PI * 2;
  const ctx = canvas.getContext('2d');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  let W, H, S, dpr, unit;           // S: shorter side, unit: radius of an average fruit
  let whole = [], halves = [], drops = [], stains = [], words = [], trail = [];
  let score, left, nextWave, combo, running = false, last = 0, flash = 0, shown;

  /* ---------- fruit, drawn once and then reused ---------- */
  const disc = (c, r, fill) => { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = fill; c.fill(); };
  const shade = (c, light, base, dark) => {
    const g = c.createRadialGradient(-0.35, -0.4, 0.05, 0, 0, 1.05);
    g.addColorStop(0, light); g.addColorStop(0.5, base); g.addColorStop(1, dark);
    return g;
  };
  const seeds = (c, n, r, w, l, colour) => {
    c.fillStyle = colour;
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate(i / n * TAU + 0.2); c.beginPath(); c.ellipse(r, 0, l, w, 0, 0, TAU); c.fill(); c.restore();
    }
  };
  const segments = (c, n, rim, pith, flesh, deep) => {
    disc(c, 0.97, rim); disc(c, 0.89, pith);
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate(i / n * TAU);
      const g = c.createRadialGradient(0, 0, 0.1, 0, 0, 0.85);
      g.addColorStop(0, flesh); g.addColorStop(1, deep);
      c.fillStyle = g; c.strokeStyle = g; c.lineWidth = 0.08; c.lineJoin = 'round';
      const a = Math.PI / n - 0.1;
      c.beginPath(); c.moveTo(0.16, 0); c.lineTo(Math.cos(a) * 0.76, Math.sin(a) * 0.76);
      c.arc(0, 0, 0.76, a, -a, true); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
  };
  const leaf = (c, x, y, turn, size, colour) => {
    c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = colour;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(size * 0.5, -size * 0.45, size, 0); c.quadraticCurveTo(size * 0.5, size * 0.35, 0, 0); c.fill();
    c.restore();
  };

  const KINDS = {
    watermelon: {
      size: 1.4, points: 1, juice: '#ee3b4b',
      outside(c) {
        disc(c, 1, shade(c, '#7cc25a', '#3f8f3c', '#1f5a28'));
        c.save(); c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.clip();
        c.strokeStyle = '#1d5226cc'; c.lineWidth = 0.13; c.lineJoin = 'round';
        for (const x of [-0.95, -0.55, -0.12, 0.32, 0.74]) {
          c.beginPath();
          for (let i = 0; i <= 14; i++) {
            const y = i / 7 - 1, bulge = Math.sqrt(Math.max(0, 1 - y * y));
            c.lineTo(x * bulge + (i % 2 ? 0.05 : -0.05), y);
          }
          c.stroke();
        }
        c.restore();
      },
      inside(c) {
        disc(c, 1, '#2f7a35'); disc(c, 0.92, '#e9f3cf'); disc(c, 0.84, '#f0525c'); disc(c, 0.6, '#ee3b4b');
        seeds(c, 11, 0.62, 0.035, 0.075, '#2b1613'); seeds(c, 6, 0.34, 0.03, 0.065, '#2b1613');
      },
    },
    orange: {
      size: 1, points: 1, juice: '#ff9d2e',
      outside(c) {
        disc(c, 1, shade(c, '#ffc46b', '#f98f1d', '#c55f07'));
        c.fillStyle = '#b8590a40';
        for (let i = 0; i < 70; i++) { const a = i * 2.4, r = Math.sqrt(i / 70) * 0.93; c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, 0.022, 0, TAU); c.fill(); }
        c.save(); c.translate(0.1, -0.72); disc(c, 0.08, '#5d7a2a'); c.restore();
      },
      inside(c) { segments(c, 10, '#f58a16', '#ffe9c4', '#ffc05a', '#fb9423'); },
    },
    lemon: {
      size: 0.95, points: 1, juice: '#ffe14d',
      outside(c) {
        c.fillStyle = shade(c, '#fff6a8', '#fbd932', '#c99d0c');
        c.beginPath(); c.moveTo(-1.18, 0); c.bezierCurveTo(-0.98, -0.2, -0.85, -0.92, 0, -0.92); c.bezierCurveTo(0.85, -0.92, 0.98, -0.2, 1.18, 0);
        c.bezierCurveTo(0.98, 0.2, 0.85, 0.92, 0, 0.92); c.bezierCurveTo(-0.85, 0.92, -0.98, 0.2, -1.18, 0); c.fill();
      },
      inside(c) { segments(c, 9, '#f6d12c', '#fffbe0', '#fff3a0', '#fbe04a'); },
    },
    apple: {
      size: 1, points: 1, juice: '#f7ecc0',
      outside(c) {
        c.fillStyle = shade(c, '#ff8f7a', '#d92b2f', '#8c0f1d');
        c.beginPath(); c.moveTo(0, -0.74); c.bezierCurveTo(0.45, -1.12, 1.05, -0.78, 1, -0.05); c.bezierCurveTo(0.95, 0.65, 0.5, 1.05, 0, 0.88);
        c.bezierCurveTo(-0.5, 1.05, -0.95, 0.65, -1, -0.05); c.bezierCurveTo(-1.05, -0.78, -0.45, -1.12, 0, -0.74); c.fill();
        c.strokeStyle = '#5b3a1e'; c.lineWidth = 0.09; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -0.7); c.quadraticCurveTo(0.02, -0.98, 0.14, -1.12); c.stroke();
        leaf(c, 0.06, -0.92, -0.35, 0.55, '#5fa53c');
      },
      inside(c) {
        disc(c, 0.97, '#c9252b'); disc(c, 0.91, '#fdf6d8'); disc(c, 0.3, '#f3e6b4');
        seeds(c, 5, 0.19, 0.05, 0.09, '#4a2a16');
      },
    },
    kiwi: {
      size: 0.86, points: 1, juice: '#93cf3c',
      outside(c) {
        disc(c, 1, shade(c, '#b98d57', '#8a6236', '#543717'));
        c.strokeStyle = '#4a30164d'; c.lineWidth = 0.025;
        for (let i = 0; i < 90; i++) { const a = i * 2.4, r = Math.sqrt(i / 90) * 0.95, x = Math.cos(a) * r, y = Math.sin(a) * r; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 0.05, y + 0.07); c.stroke(); }
      },
      inside(c) {
        disc(c, 0.97, '#7a5630');
        const g = c.createRadialGradient(0, 0, 0.1, 0, 0, 0.92);
        g.addColorStop(0, '#f4f7d3'); g.addColorStop(0.28, '#e9f2b9'); g.addColorStop(0.36, '#a5d84a'); g.addColorStop(1, '#6fae22');
        disc(c, 0.92, g); seeds(c, 22, 0.43, 0.028, 0.06, '#1d1a10');
      },
    },
    onion: {
      size: 1.05, points: 3, juice: '#e9d3f0', word: 'No chance!',
      outside(c) {
        c.fillStyle = shade(c, '#dd9ac8', '#a23f86', '#5f1b52');
        c.beginPath(); c.moveTo(0.06, -1.22); c.bezierCurveTo(0.12, -0.9, 0.98, -0.75, 1, 0.08); c.bezierCurveTo(1, 0.68, 0.5, 0.96, 0, 0.98);
        c.bezierCurveTo(-0.5, 0.96, -1, 0.68, -1, 0.08); c.bezierCurveTo(-0.98, -0.75, -0.12, -0.9, -0.1, -1.2); c.closePath(); c.fill();
        c.strokeStyle = '#5a184c66'; c.lineWidth = 0.03;
        for (const x of [-0.75, -0.4, 0, 0.4, 0.75]) { c.beginPath(); c.moveTo(x * 0.1, -0.95); c.bezierCurveTo(x * 1.2, -0.5, x * 1.3, 0.5, x * 0.15, 0.95); c.stroke(); }
        c.strokeStyle = '#d9c39a'; c.lineCap = 'round';
        for (const x of [-0.12, -0.03, 0.06, 0.14]) { c.beginPath(); c.moveTo(x * 0.6, 0.95); c.lineTo(x * 1.6, 1.14); c.stroke(); }
      },
      inside(c) {
        for (const [r, colour] of [[0.97, '#8c2f74'], [0.9, '#f8effa'], [0.77, '#c67fb6'], [0.73, '#faf3fb'], [0.58, '#cf90c0'], [0.54, '#fbf5fc'], [0.39, '#d7a0ca'], [0.35, '#fcf8fd'], [0.19, '#dcaed1'], [0.15, '#fdfafd']]) disc(c, r, colour);
      },
    },
    firework: {
      size: 1, points: -5, juice: '#ffcf5a', danger: true,
      outside(c) {
        const g = c.createLinearGradient(-0.5, 0, 0.5, 0);
        g.addColorStop(0, '#8e1220'); g.addColorStop(0.35, '#f0444c'); g.addColorStop(1, '#8e1220');
        c.fillStyle = g; c.fillRect(-0.48, -0.55, 0.96, 1.5);
        c.fillStyle = '#ffd566'; c.fillRect(-0.48, -0.3, 0.96, 0.16); c.fillRect(-0.48, 0.55, 0.96, 0.16);
        c.beginPath();
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? 0.13 : 0.3; c.lineTo(Math.cos(a) * r, 0.2 + Math.sin(a) * r); }
        c.fill();
        c.fillStyle = '#b3202c'; c.beginPath(); c.moveTo(-0.62, -0.52); c.lineTo(0, -1.12); c.lineTo(0.62, -0.52); c.fill();
      },
    },
  };
  const FRUIT = Object.keys(KINDS).filter((k) => !KINDS[k].danger && k !== 'onion');

  function render(paint, radius) {
    const c = document.createElement('canvas'), half = Math.ceil(radius * 1.3 * dpr);
    c.width = c.height = half * 2;
    const k = c.getContext('2d');
    k.translate(half, half); k.scale(radius * dpr, radius * dpr);
    paint(k);
    return { image: c, half: half / dpr };
  }
  const stamp = (s) => ctx.drawImage(s.image, -s.half, -s.half, s.half * 2, s.half * 2);

  function fit() {
    const d = Math.min(2, devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (W === w && H === h && d === dpr) return;
    W = w; H = h; dpr = d; S = Math.min(W, H);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    unit = Math.min(74, Math.max(36, S * 0.098));
    for (const kind of Object.values(KINDS)) {
      kind.r = unit * kind.size;
      kind.skin = render(kind.outside, kind.r);
      if (kind.inside) kind.flesh = render(kind.inside, kind.r);
    }
  }

  /* ---------- throwing ---------- */
  const gravity = () => H * 1.15;
  function toss(name) {
    const kind = KINDS[name], g = gravity(), x = rnd(0.14, 0.86) * W;
    const rise = H * rnd(0.6, 0.88), vy = -Math.sqrt(2 * g * rise), air = -2 * vy / g;
    whole.push({
      kind, x, y: H + kind.r * 1.3, vx: (rnd(0.2, 0.8) * W - x) / air * rnd(0.6, 1.2), vy,
      turn: rnd(0, TAU), spin: rnd(-2.6, 2.6),
    });
  }
  function wave() {
    const progress = 1 - left / ROUND, count = 1 + Math.floor(rnd(0, 2.2 + progress * 2.4));
    for (let i = 0; i < count; i++) toss(Math.random() < 0.14 ? 'onion' : pick(FRUIT));
    if (progress > 0.12 && Math.random() < 0.2 + progress * 0.2) toss('firework');
    nextWave = rnd(0.75, 1.15) * (1.25 - progress * 0.5);
  }

  /* ---------- the knife ---------- */
  // Held near the middle of the edge. The edge always leads, and the handle stays
  // towards the lower right, the way it would in a right hand.
  const hand = { x: 0, y: 0, down: false, seen: false, angle: 0.5, side: -1, aim: 0.5, face: -1, show: 0 };
  function steer(dx, dy) {
    const move = Math.atan2(dy, dx), hx = Math.sin(move), hy = -Math.cos(move);
    const straight = hx * 0.5 + hy * 0.86, bias = hand.face > 0 ? 0.25 : -0.25; // stick with the current side unless it's clearly wrong
    hand.face = straight + bias > 0 ? 1 : -1;
    hand.aim = hand.face > 0 ? move : move - Math.PI;
  }
  function drawKnife() {
    if (hand.show < 0.02 || !knife.complete || !knife.naturalWidth) return;
    const long = Math.min(560, Math.max(S * 0.72, 250)), k = long / 1381;
    ctx.save();
    ctx.globalAlpha = hand.show;
    ctx.translate(hand.x, hand.y); ctx.rotate(hand.angle);
    ctx.scale(k * (Math.abs(hand.side) < 0.08 ? 0.08 : hand.side), k);
    ctx.drawImage(knife, -172, -880, 190, 1381);
    ctx.restore();
  }

  /* ---------- slicing ---------- */
  function say(text, x, y, size = 1, colour = '#fff6e6') {
    words.push({ text, x: Math.min(W - 70, Math.max(70, x)), y: Math.max(90, y), size, colour, age: 0 });
  }
  function splash(kind, x, y, angle, amount) {
    for (let i = 0; i < amount; i++) {
      const a = kind.danger ? rnd(0, TAU) : angle + (Math.random() < 0.5 ? 0 : Math.PI) + rnd(-0.7, 0.7), v = rnd(0.2, 1.5) * unit * 7;
      drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - unit * 2, r: rnd(0.04, 0.13) * unit, colour: kind.juice, age: 0, life: rnd(0.4, 0.9) });
    }
  }
  function slice(f, angle) {
    const { kind, x, y } = f;
    if (kind.danger) {
      splash(kind, x, y, 0, 60);
      score = Math.max(0, score + kind.points); flash = calm ? 0 : 1; combo.count = 0;
      say('Boom! −5', x, y, 1.2, '#ffcf5a');
      return;
    }
    const push = unit * 2.3, nx = -Math.sin(angle), ny = Math.cos(angle);
    for (const side of [1, -1]) {
      halves.push({
        kind, x, y, vx: f.vx * 0.6 + nx * side * push, vy: Math.min(f.vy, 0) * 0.45 + ny * side * push - unit,
        cut: angle, skin: f.turn - angle, side, spin: side * rnd(0.8, 2.2), age: 0, tip: rnd(0, 1),
      });
    }
    splash(kind, x, y, angle, 16);
    stains.push({ x, y, colour: kind.juice, age: 0, blobs: Array.from({ length: 9 }, () => { const a = rnd(0, TAU), d = rnd(0, 1.2) ** 1.5; return [Math.cos(a) * d * kind.r, Math.sin(a) * d * kind.r, rnd(0.1, 0.45) * kind.r * (1.3 - d * 0.7)]; }) });
    score += kind.points;
    combo.count++; combo.time = 0.28; combo.x = x; combo.y = y;
    say(kind.word ? `${kind.word} +${kind.points}` : `+${kind.points}`, x, y - kind.r * 0.6, kind.word ? 1 : 0.8);
  }
  function swipe(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy || 1;
    whole = whole.filter((f) => {
      const t = Math.max(0, Math.min(1, ((f.x - x0) * dx + (f.y - y0) * dy) / len2));
      const near = Math.hypot(f.x - x0 - dx * t, f.y - y0 - dy * t);
      if (near > f.kind.r * (f.kind.danger ? 0.72 : 1.08)) return true; // forgiving on fruit, fair on fireworks
      slice(f, Math.atan2(dy, dx));
      return false;
    });
  }

  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let finger = null;
  function down(e) {
    if (finger !== null) return;
    finger = e.pointerId;
    [hand.x, hand.y] = at(e); hand.down = hand.seen = true;
    hand.time = e.timeStamp; trail = [];
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  }
  function move(e) {
    const mouse = e.pointerType === 'mouse';
    if (finger === null ? !mouse : e.pointerId !== finger) return;
    const [x, y] = at(e), dx = x - hand.x, dy = y - hand.y, d = Math.hypot(dx, dy);
    if (!hand.seen) { hand.x = x; hand.y = y; hand.seen = true; hand.time = e.timeStamp; return; }
    if (d < 1) return;
    const speed = d / Math.max(4, e.timeStamp - hand.time) * 1000;
    if (d > 2.5) steer(dx, dy);
    if (running && left > 0 && speed > S * 0.45) swipe(hand.x, hand.y, x, y); // resting the knife on fruit doesn't cut it
    trail.push({ x, y, age: 0 });
    hand.x = x; hand.y = y; hand.time = e.timeStamp;
  }
  function up(e) {
    if (e.pointerId !== finger) return;
    finger = null; hand.down = false;
    if (e.pointerType !== 'mouse') hand.seen = false;
  }

  /* ---------- each frame ---------- */
  function update(dt) {
    const g = gravity() * dt;
    const ending = left <= 0;
    if (!ending) {
      left = Math.max(0, left - dt); nextWave -= dt;
      if (nextWave <= 0 && left > 1.2) wave();
    }
    if (combo.count && (combo.time -= dt) <= 0) {
      if (combo.count >= 3) { score += combo.count; say(`${combo.count} in one! +${combo.count}`, combo.x, combo.y - unit * 1.6, 1.35, '#ffd566'); }
      combo.count = 0;
    }
    for (const f of whole) { f.vy += g; f.x += f.vx * dt; f.y += f.vy * dt; f.turn += f.spin * dt; }
    for (const p of halves) { p.vy += g; p.x += p.vx * dt; p.y += p.vy * dt; p.cut += p.spin * dt; p.age += dt; }
    for (const p of drops) { p.vy += g * 0.8; p.x += p.vx * dt; p.y += p.vy * dt; p.age += dt; }
    for (const list of [stains, words, trail]) for (const p of list) p.age += dt;
    whole = whole.filter((f) => f.vy < 0 || f.y < H + f.kind.r * 2);
    halves = halves.filter((p) => p.y < H + p.kind.r * 2);
    drops = drops.filter((p) => p.age < p.life);
    stains = stains.filter((p) => p.age < 2.4);
    words = words.filter((p) => p.age < 1);
    trail = trail.filter((p) => p.age < 0.13);
    flash = Math.max(0, flash - dt * 3);
    const k = 1 - Math.exp(-dt * 22);
    let turn = (hand.aim - hand.angle) % TAU;
    if (turn > Math.PI) turn -= TAU; else if (turn < -Math.PI) turn += TAU;
    hand.angle += turn * k; hand.side += (hand.face - hand.side) * k;
    hand.show += ((hand.seen ? 1 : 0) - hand.show) * k;
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const s of stains) {
      ctx.globalAlpha = 0.26 * (1 - s.age / 2.4); ctx.fillStyle = s.colour;
      ctx.beginPath();
      for (const [x, y, r] of s.blobs) { ctx.moveTo(s.x + x + r, s.y + y); ctx.arc(s.x + x, s.y + y, r, 0, TAU); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const p of halves) {
      const r = p.kind.r;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.cut);
      ctx.save(); ctx.beginPath(); ctx.rect(-r * 1.5, p.side > 0 ? 0 : -r * 1.5, r * 3, r * 1.5); ctx.clip();
      ctx.rotate(p.skin); stamp(p.kind.skin); ctx.restore();
      ctx.scale(1, 0.2 + 0.32 * Math.min(1, p.age * 3) * (0.6 + 0.4 * p.tip)); // the cut face tips into view
      stamp(p.kind.flesh);
      ctx.restore();
    }
    for (const f of whole) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.turn);
      if (f.kind.danger) { // warning glow and a fizzing fuse
        const r = f.kind.r, glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.9);
        glow.addColorStop(0, '#ff5a3c66'); glow.addColorStop(1, '#ff5a3c00');
        ctx.fillStyle = glow; ctx.fillRect(-r * 2, -r * 2, r * 4, r * 4);
        ctx.fillStyle = '#ffe9a6';
        for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(rnd(-0.3, 0.3) * r, rnd(0.98, 1.5) * r, rnd(0.03, 0.09) * r, 0, TAU); ctx.fill(); }
      }
      stamp(f.kind.skin);
      ctx.restore();
    }
    for (const p of drops) {
      ctx.globalAlpha = 1 - p.age / p.life; ctx.fillStyle = p.colour;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (trail.length > 1) {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#fff';
      for (let i = 1; i < trail.length; i++) {
        const life = 1 - trail[i].age / 0.13;
        ctx.globalAlpha = life * 0.7; ctx.lineWidth = life * unit * 0.24;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    drawKnife();
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const w of words) {
      ctx.globalAlpha = Math.min(1, (1 - w.age) * 2.5);
      ctx.font = `600 ${Math.round(Math.max(20, unit * 0.52) * w.size)}px Jost, Futura, sans-serif`;
      ctx.strokeStyle = '#1d1511cc'; ctx.lineWidth = 5; ctx.fillStyle = w.colour;
      ctx.strokeText(w.text, w.x, w.y - w.age * 42); ctx.fillText(w.text, w.x, w.y - w.age * 42);
    }
    ctx.globalAlpha = 1;
    if (flash) { ctx.fillStyle = `rgba(255,214,130,${flash * 0.55})`; ctx.fillRect(0, 0, W, H); }
  }
  function report() {
    const now = `${score}/${Math.ceil(left)}`;
    if (now !== shown) { shown = now; onTick(score, Math.ceil(left)); }
  }
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.034, Math.max(0, (now - last) / 1000)); // leaving the tab pauses the game
    last = now;
    fit(); update(dt); draw(); report();
    if (left <= 0 && !whole.length && !halves.length && !words.length && !combo.count) { stop(); onEnd(score); return; }
    requestAnimationFrame(frame);
  }

  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  function stop() {
    running = false;
    for (const k in events) canvas.removeEventListener(k, events[k]);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  function start() {
    if (running) stop();
    fit();
    whole = []; halves = []; drops = []; stains = []; words = []; trail = [];
    score = 0; left = ROUND; nextWave = 1.1; combo = { count: 0, time: 0 }; flash = 0; shown = '';
    finger = null; hand.down = hand.seen = false; hand.show = 0;
    for (const k in events) canvas.addEventListener(k, events[k]);
    running = true; last = performance.now();
    report();
    requestAnimationFrame(frame);
  }
  return { start, stop, running: () => running };
}
