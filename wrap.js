/* Wrapping paper you can really tear.

   The paper is a mesh of small triangles stuck to the lid. Dragging grabs a patch
   and folds it over; paper ahead of the finger peels off the box, paper at the
   sides and behind splits, which leaves a torn strip in your hand.

   const paper = wrapPresent(canvas, () => lidElement.getBoundingClientRect(), onDone)
   paper.unwrap() tears everything off, for keyboards and the impatient.
   Returns null if the browser has no WebGL. */
function wrapPresent(canvas, getRect, onDone, onFirstTear = () => {}) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true });
  if (!gl) return null;

  const STUCK = 0, FREE = 1, HELD = 2;
  const MARGIN = 2;              // paper overhangs the lid by this much
  const PEEL_AT = 1.07;          // stretch at which paper gives way
  const DONE_AT = 0.3;           // when this much is left, the rest falls off
  const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

  let W, H, ox, oy, short, cell, dpr;
  function place() {
    const r = getRect();
    ox = r.left - MARGIN; oy = r.top - MARGIN;
    return [r.width + MARGIN * 2, r.height + MARGIN * 2];
  }
  [W, H] = place();
  short = Math.min(W, H);
  cell = short / 17;

  /* ---------- mesh ---------- */
  const nx = Math.round(W / cell), ny = Math.round(H / cell);
  const triCount = nx * ny * 2, MAX = triCount * 3;
  const F = () => new Float32Array(MAX);
  const x = F(), y = F(), z = F(), px = F(), py = F(), pz = F(), u = F(), v = F();
  const nX = F(), nY = F(), nZ = F(), hx = F(), hy = F();
  const state = new Uint8Array(MAX), corners = [];
  let n = 0;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const jx = i && i < nx ? rnd(0.34, -0.34) : 0, jy = j && j < ny ? rnd(0.34, -0.34) : 0;
      u[n] = x[n] = px[n] = (i + jx) * W / nx;
      v[n] = y[n] = py[n] = (j + jy) * H / ny;
      corners[n++] = [];
    }
  }
  const tv = new Int32Array(triCount * 3), te = new Int32Array(triCount * 3), dead = new Uint8Array(triCount);
  let t = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      const pair = Math.random() < 0.5 ? [a, b, d, a, d, c] : [a, b, c, b, d, c];
      tv.set(pair, t * 3); t += 2;
    }
  }
  const edges = [], byKey = new Map();
  for (let k = 0; k < triCount * 3; k++) {
    const q = k - k % 3, a = tv[k], b = tv[q + (k + 1) % 3];
    corners[a].push(k);
    const key = a < b ? a * MAX + b : b * MAX + a;
    if (byKey.has(key)) { const e = byKey.get(key); edges[e].k1 = k; te[k] = e; } else {
      byKey.set(key, edges.length); te[k] = edges.length;
      edges.push({ k0: k, k1: -1, rest: Math.hypot(u[a] - u[b], v[a] - v[b]), bend: 0, cut: false });
    }
  }
  const next = (k) => k - k % 3 + (k + 1) % 3, prev = (k) => k - k % 3 + (k + 2) % 3;
  const tri = (k) => (k - k % 3) / 3;
  for (const e of edges) if (e.k1 >= 0) {
    const a = tv[prev(e.k0)], b = tv[prev(e.k1)];
    e.bend = Math.hypot(u[a] - u[b], v[a] - v[b]);
  }

  // the order tension is worked out in: end to end along the long side
  const order = edges.map((e, i) => i);
  if (W > H) order.sort((a, b) => u[tv[edges[a].k0]] - u[tv[edges[b].k0]]);

  /* ---------- tearing ---------- */
  // After edges are cut, a point whose triangles no longer touch becomes several points.
  function separate(p) {
    const left = new Set(corners[p]);
    let first = true;
    while (left.size) {
      const group = [left.values().next().value];
      left.delete(group[0]);
      for (let g = 0; g < group.length; g++) {
        for (const side of [group[g], prev(group[g])]) {
          const e = edges[te[side]];
          if (e.cut || e.k1 < 0) continue;
          const other = side === e.k0 ? e.k1 : e.k0;
          for (const k of [other, next(other)]) if (left.delete(k)) group.push(k);
        }
      }
      if (first) { corners[p] = group; first = false; continue; }
      const c = n++;
      x[c] = x[p]; y[c] = y[p]; z[c] = z[p]; px[c] = px[p]; py[c] = py[p]; pz[c] = pz[p];
      u[c] = u[p]; v[c] = v[p]; hx[c] = hx[p]; hy[c] = hy[p]; state[c] = state[p];
      corners[c] = group;
      for (const k of group) tv[k] = c;
    }
  }
  function cut(list) {
    const touched = new Set();
    for (const e of list) {
      if (e.cut || e.k1 < 0) continue;
      for (const k of [e.k0, next(e.k0), e.k1, next(e.k1)]) touched.add(tv[k]);
      e.cut = true;
    }
    touched.forEach(separate);
  }
  const lifted = (k) => { // does this corner's triangle have a point that's off the box?
    const q = k - k % 3;
    return state[tv[q]] !== STUCK || state[tv[q + 1]] !== STUCK || state[tv[q + 2]] !== STUCK;
  };
  // Tear through a stuck point: its lifted triangles come away, the rest stay put.
  function split(p) {
    const mine = corners[p].slice(), up = new Map(mine.map((k) => [tri(k), lifted(k)]));
    const list = [];
    for (const k of mine) for (const side of [k, prev(k)]) {
      const e = edges[te[side]];
      if (e.k1 >= 0 && !e.cut && up.get(tri(e.k0)) !== up.get(tri(e.k1))) list.push(e);
    }
    cut(list);
    for (const k of mine) {
      if (up.get(tri(k))) state[tv[k]] = FREE;
      else if (z[tv[k]] === 0) z[tv[k]] = pz[tv[k]] = rnd(cell * 0.32); // crumpled lip
    }
  }

  /* ---------- the hand ---------- */
  let hand = null;   // { x, y, tx, ty, sx, sy, dx, dy, vx, vy, travel, coast, half }
  let pointer = null, started = false, finished = false;

  const stuckAt = (hxx, hyy, r) => {
    const found = [];
    for (let p = 0; p < n; p++) if (state[p] === STUCK && (x[p] - hxx) ** 2 + (y[p] - hyy) ** 2 < r * r) found.push(p);
    return found;
  };
  function grab(gx, gy, dx, dy) {
    const patch = stuckAt(gx, gy, short * 0.13);
    if (patch.length < 3) return false;
    const len = Math.hypot(dx, dy) || 1;
    hand = {
      x: gx, y: gy, tx: gx, ty: gy, sx: gx, sy: gy, dx: dx / len, dy: dy / len, vx: 0, vy: 0,
      travel: 0, coast: 0, half: short * rnd(0.31, 0.23), wave: rnd(6),
    };
    for (const p of patch) { state[p] = HELD; hx[p] = x[p] - gx; hy[p] = y[p] - gy; }
    if (!started) { started = true; onFirstTear(); }
    return true;
  }
  function letGo() {
    // whatever is still attached rips off with the piece
    for (let pass = 0, limit = n; pass < limit; pass++) {
      if (state[pass] === STUCK && corners[pass].some(lifted)) split(pass);
    }
    for (let p = 0; p < n; p++) if (state[p] === HELD) {
      state[p] = FREE;
      px[p] = x[p] - hand.vx * 0.8; py[p] = y[p] - hand.vy * 0.8; pz[p] = z[p] - 2;
    }
    hand = null;
    tidy();
  }
  function moveHand(share) {
    let mx = (hand.tx - hand.x) * share, my = (hand.ty - hand.y) * share, m = Math.hypot(mx, my);
    const most = cell; // the paper drags a little behind a fast hand
    if (m > most) { mx *= most / m; my *= most / m; m = most; }
    hand.x += mx; hand.y += my; hand.travel += m;
    if (m > 0.3) {
      const k = Math.min(0.35, m / (short * 0.25));
      const dx = hand.dx * (1 - k) + mx / m * k, dy = hand.dy * (1 - k) + my / m * k, l = Math.hypot(dx, dy) || 1;
      hand.dx = dx / l; hand.dy = dy / l;
    }
    // the held patch turns over as it is pulled, showing the back of the paper
    const turn = Math.min(1, hand.travel / (short * 0.75)) * 2.7, c = Math.cos(turn), s = Math.sin(turn);
    const lift = Math.min(cell * 3.6, cell * 0.8 + hand.travel * 0.3);
    for (let p = 0; p < n; p++) if (state[p] === HELD) {
      const along = hx[p] * hand.dx + hy[p] * hand.dy, side = -hx[p] * hand.dy + hy[p] * hand.dx;
      x[p] = px[p] = hand.x + hand.dx * along * c - hand.dy * side * 0.86;
      y[p] = py[p] = hand.y + hand.dy * along * c + hand.dx * side * 0.86;
      z[p] = pz[p] = Math.max(1.5, lift - along * s);
    }
  }
  // Paper that is overstretched either peels (in the path of the strip) or splits.
  function giveWay() {
    const peel = new Set(), rip = new Set(), snap = [];
    // folded back on itself, a strip peels half as far as the hand has moved
    const fold = hand ? ((hand.x - hand.sx) * hand.dx + (hand.y - hand.sy) * hand.dy) * 0.48 : 0;
    for (const e of edges) {
      if (e.cut) continue;
      const a = tv[e.k0], b = tv[next(e.k0)];
      if (state[a] === STUCK && state[b] === STUCK) continue;
      const len = Math.hypot(x[a] - x[b], y[a] - y[b], z[a] - z[b]);
      if (state[a] !== STUCK && state[b] !== STUCK) {
        if (len > e.rest * (hand ? 3.2 : 1.8) && !(state[a] === HELD && state[b] === HELD)) snap.push(e);
        continue;
      }
      const p = state[a] === STUCK ? a : b;
      const taut = len > e.rest * PEEL_AT;
      if (!hand) { if (taut) rip.add(p); continue; }
      const side = Math.abs(-(x[p] - hand.x) * hand.dy + (y[p] - hand.y) * hand.dx);
      const ahead = (x[p] - hand.sx) * hand.dx + (y[p] - hand.sy) * hand.dy;
      const at = ahead / short;
      const half = hand.half * (1 + 0.16 * Math.sin(at * 5 + hand.wave) + 0.1 * Math.sin(at * 13 + hand.wave * 2));
      const inside = side < half && ahead > -cell * 1.5;
      if (taut || (inside && ahead < fold)) (inside ? peel : rip).add(p);
    }
    rip.forEach((p) => { if (state[p] === STUCK) split(p); });
    if (snap.length) cut(snap);
    peel.forEach((p) => { state[p] = FREE; z[p] = Math.max(z[p], 0.5); });
  }
  const pieceAttached = () => {
    for (const e of edges) if (!e.cut && (state[tv[e.k0]] === STUCK) !== (state[tv[next(e.k0)]] === STUCK)) return true;
    return false;
  };

  // Drop scraps too small to bother with, and finish once most of the paper is gone.
  function tidy() {
    const seen = new Uint8Array(triCount), whole = (q) => !dead[q] && !lifted(q * 3);
    let left = 0;
    const scraps = [];
    for (let q = 0; q < triCount; q++) {
      if (seen[q] || !whole(q)) continue;
      const group = [q]; seen[q] = 1;
      for (let g = 0; g < group.length; g++) for (let c = 0; c < 3; c++) {
        const k = group[g] * 3 + c, e = edges[te[k]];
        if (e.cut || e.k1 < 0) continue;
        const o = tri(k === e.k0 ? e.k1 : e.k0);
        if (!seen[o] && whole(o)) { seen[o] = 1; group.push(o); }
      }
      if (group.length < triCount * 0.05) scraps.push(...group); else left += group.length;
    }
    for (const q of scraps) for (let c = 0; c < 3; c++) loosen(tv[q * 3 + c], 1.5);
    if (left / triCount < DONE_AT) unwrap();
  }
  function loosen(p, push) {
    if (state[p] !== STUCK) return;
    state[p] = FREE;
    px[p] = x[p] - (x[p] / W - 0.5) * push * 3 - rnd(0.4, -0.4);
    py[p] = y[p] + push * rnd(1.4, 0.8);
    pz[p] = z[p] - push * rnd(1.3, 0.7);
  }
  // Everything still on the box bursts into a handful of ragged pieces.
  function unwrap() {
    if (finished) return;
    finished = true;
    if (!started) { started = true; onFirstTear(); }
    const seeds = Array.from({ length: 9 }, () => [rnd(W), rnd(H), rnd(5, 2.4), rnd(1, -1)]);
    const nearest = (q) => {
      let best = 0, d = 1e9;
      const cx = (u[tv[q * 3]] + u[tv[q * 3 + 1]] + u[tv[q * 3 + 2]]) / 3, cy = (v[tv[q * 3]] + v[tv[q * 3 + 1]] + v[tv[q * 3 + 2]]) / 3;
      seeds.forEach((s, i) => { const l = Math.hypot(s[0] - cx, s[1] - cy); if (l < d) { d = l; best = i; } });
      return best;
    };
    const owner = Array.from({ length: triCount }, (_, q) => nearest(q));
    cut(edges.filter((e) => e.k1 >= 0 && owner[tri(e.k0)] !== owner[tri(e.k1)] && !lifted(e.k0) && !lifted(e.k1)));
    for (let p = 0; p < n; p++) if (state[p] === STUCK) {
      const s = seeds[owner[tri(corners[p][0])]];
      state[p] = FREE;
      px[p] = x[p] - (s[0] / W - 0.5) * s[2] * 2.4 - (y[p] - s[1]) * s[3] * 0.02;
      py[p] = y[p] + s[2] * 1.3 + (x[p] - s[0]) * s[3] * 0.02;
      pz[p] = z[p] - s[2] * (1 + 0.6 * (x[p] - s[0]) / short * s[3]);
    }
    setTimeout(onDone, 550);
  }

  /* ---------- physics ---------- */
  function join(a, b, rest, stiff) {
    const wa = state[a] === FREE ? 1 : 0, wb = state[b] === FREE ? 1 : 0;
    if (!(wa + wb)) return;
    const dx = x[b] - x[a], dy = y[b] - y[a], dz = z[b] - z[a], d = Math.hypot(dx, dy, dz) || 0.001;
    const f = (d - rest) / d / (wa + wb) * stiff;
    if (wa) { x[a] += dx * f; y[a] += dy * f; z[a] += dz * f; }
    if (wb) { x[b] -= dx * f; y[b] -= dy * f; z[b] -= dz * f; }
  }
  let clock = 0;
  function step() {
    clock += 1 / 120;
    const g = short * 0.00052 * (hand ? 0.5 : 1), floor = innerHeight - oy + short;
    if (hand) moveHand(0.5);
    for (let p = 0; p < n; p++) {
      if (state[p] !== FREE) continue;
      const vx = (x[p] - px[p]) * 0.988, vy = (y[p] - py[p]) * 0.988, vz = (z[p] - pz[p]) * 0.975;
      px[p] = x[p]; py[p] = y[p]; pz[p] = z[p];
      const flutter = Math.sin(clock * 5 + u[p] / short * 3 + v[p] / short * 2) * g * 0.35;
      x[p] += vx + flutter; y[p] += vy + g; z[p] += vz + flutter * 0.6;
    }
    for (let i = 0; i < 10; i++) {
      // sweep one way, then back: a pull crosses it in one pass, so paper doesn't stretch
      for (let m = 0; m < edges.length; m++) {
        const e = edges[order[i & 1 ? edges.length - 1 - m : m]], a = tv[e.k0], b = tv[next(e.k0)];
        if (state[a] === FREE || state[b] === FREE) join(a, b, e.rest, 1);
        if (e.cut) join(tv[e.k1], tv[next(e.k1)], e.rest, 1);
        else if (e.k1 >= 0 && i < 4) join(tv[prev(e.k0)], tv[prev(e.k1)], e.bend, 0.3);
      }
      for (let p = 0; p < n; p++) if (state[p] === FREE && z[p] < 1) z[p] = 1;
    }
    giveWay();
    for (let q = 0; q < triCount; q++) if (!dead[q] && y[tv[q * 3]] > floor) dead[q] = 1;
  }

  /* ---------- drawing ---------- */
  function paint() { // the printed side: midnight blue with gold stars
    const c = document.createElement('canvas'), s = Math.min(2, 2048 / Math.max(W, H));
    c.width = Math.round(W * s); c.height = Math.round(H * s);
    const k = c.getContext('2d');
    k.scale(c.width / W, c.height / H);
    k.fillStyle = '#1f3a6e'; k.fillRect(0, 0, W, H);
    const gap = short / 4.2, gold = ['#e9c46a', '#f3dc9b', '#d9a93f'];
    const star = (cx, cy, r, points, inner, turn) => {
      k.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const a = turn + i * Math.PI / points, q = i % 2 ? r * inner : r;
        k.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
      }
      k.closePath(); k.fill();
    };
    for (let j = -1, row = 0; j * gap * 0.86 < H + gap; j++, row++) {
      for (let i = -1; i * gap < W + gap; i++) {
        const cx = (i + (row % 2) / 2 + 0.3) * gap, cy = (j + 0.5) * gap * 0.86, kind = (i * 2 + row + 8) % 3;
        k.fillStyle = gold[(i + row * 2 + 8) % 3];
        if (kind === 0) star(cx, cy, gap * 0.25, 5, 0.42, -Math.PI / 2 + rnd(0.3, -0.3));
        else if (kind === 1) star(cx, cy, gap * 0.22, 8, 0.16, rnd(1));
        else star(cx, cy, gap * 0.15, 4, 0.3, 0);
        k.globalAlpha = 0.8;
        for (const [dx, dy, r] of [[0.5, 0.02, 0.028], [0.27, 0.4, 0.02], [-0.22, 0.36, 0.024]]) {
          k.beginPath(); k.arc(cx + dx * gap, cy + dy * gap, r * gap, 0, 7); k.fill();
        }
        k.globalAlpha = 1;
      }
    }
    // soft roll-off where the paper folds over the edges of the box
    for (const [x0, y0, x1, y1] of [[0, 0, 1, 0], [W, 0, W - 1, 0], [0, 0, 0, 1], [0, H, 0, H - 1]]) {
      const w = short * 0.07, f = k.createLinearGradient(x0, y0, x0 + (x1 - x0) * w, y0 + (y1 - y0) * w);
      f.addColorStop(0, '#0008'); f.addColorStop(0.3, '#ffffff12'); f.addColorStop(1, '#fff0');
      k.fillStyle = f; k.fillRect(0, 0, W, H);
    }
    return c;
  }
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s); };
  const program = gl.createProgram();
  compile(gl.VERTEX_SHADER, `
    attribute vec3 pos, nor, rim; attribute vec2 uv;
    uniform vec2 view, origin, mid; uniform float shadow;
    varying vec3 vn, vr; varying vec2 vu;
    void main() {
      vec2 p = pos.xy + shadow * (vec2(2., 3.) + pos.z * vec2(.22, .4));
      p = mid + (p - mid) * (1. + (1. - shadow) * pos.z / 900.) + origin;
      vn = nor; vr = rim; vu = uv;
      gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., -clamp(pos.z / 1500., -.9, .9), 1.);
    }`);
  compile(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D print; uniform vec2 size; uniform float shadow, grain;
    varying vec3 vn, vr; varying vec2 vu;
    float hash(vec2 p) { p = fract(p * vec2(.1031, .1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      float edge = min(vr.x, min(vr.y, vr.z)), rough = noise(vu / grain * 5.);
      if (edge < grain * .16 * noise(vu / grain * 9.)) discard;
      if (shadow > .5) { gl_FragColor = vec4(0., 0., 0., .3); return; }
      vec3 nn = normalize(vn);
      bool back = nn.z < 0.;
      if (back) nn = -nn;
      vec3 fibre = vec3(.95, .93, .89) * (.94 + .08 * noise(vu * 1.7));
      vec3 c = back ? fibre * .95 : texture2D(print, vu / size).rgb;
      if (!back && edge < grain * (.1 + .42 * rough)) c = fibre;
      vec3 sun = normalize(vec3(-.45, -.6, .9));
      float light = .42 + .7 * max(0., dot(nn, sun));
      float gloss = pow(max(0., dot(reflect(-sun, nn), vec3(0., 0., 1.))), 14.);
      gl_FragColor = vec4(c * light + (back ? .03 : .16) * gloss, 1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); return null; }
  gl.useProgram(program);
  const at = (name) => gl.getUniformLocation(program, name);
  const U = Object.fromEntries(['view', 'origin', 'mid', 'shadow', 'size', 'grain'].map((k) => [k, at(k)]));
  const STRIDE = 11, data = new Float32Array(triCount * 3 * STRIDE), buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  [['pos', 3, 0], ['nor', 3, 3], ['rim', 3, 6], ['uv', 2, 9]].forEach(([name, size, off]) => {
    const a = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, size, gl.FLOAT, false, STRIDE * 4, off * 4);
  });
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint());
  for (const [k, val] of [['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE'], ['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR']]) {
    gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[val]);
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function fit() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
  }
  function draw() {
    nX.fill(0, 0, n); nY.fill(0, 0, n); nZ.fill(0, 0, n);
    for (let q = 0; q < triCount; q++) {
      if (dead[q]) continue;
      const a = tv[q * 3], b = tv[q * 3 + 1], c = tv[q * 3 + 2];
      const ax = x[b] - x[a], ay = y[b] - y[a], az = z[b] - z[a], bx = x[c] - x[a], by = y[c] - y[a], bz = z[c] - z[a];
      const mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx;
      for (const p of [a, b, c]) { nX[p] += mx; nY[p] += my; nZ[p] += mz; }
    }
    // paper still on the box first, then everything in the air
    let o = 0, flat = 0;
    for (const air of [false, true]) {
      for (let q = 0; q < triCount; q++) {
        if (dead[q] || lifted(q * 3) !== air) continue;
        const a = tv[q * 3], b = tv[q * 3 + 1], c = tv[q * 3 + 2];
        const area = Math.abs((u[b] - u[a]) * (v[c] - v[a]) - (v[b] - v[a]) * (u[c] - u[a]));
        for (let i = 0; i < 3; i++) {
          const p = tv[q * 3 + i];
          data[o] = x[p]; data[o + 1] = y[p]; data[o + 2] = z[p];
          data[o + 3] = nX[p]; data[o + 4] = nY[p]; data[o + 5] = nZ[p];
          for (let k = 0; k < 3; k++) { // distance from this corner to each torn side
            const e = edges[te[q * 3 + k]];
            data[o + 6 + k] = !e.cut ? 999 : i === (k + 2) % 3 ? area / e.rest : 0;
          }
          data[o + 9] = u[p]; data[o + 10] = v[p];
          o += STRIDE;
        }
      }
      if (!air) flat = o / STRIDE;
    }
    const total = o / STRIDE;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, o));
    gl.uniform2f(U.view, innerWidth, innerHeight); gl.uniform2f(U.origin, ox, oy);
    gl.uniform2f(U.mid, W / 2, H / 2); gl.uniform2f(U.size, W, H); gl.uniform1f(U.grain, cell * 0.75);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.uniform1f(U.shadow, 0);
    gl.drawArrays(gl.TRIANGLES, 0, flat);
    if (total > flat) {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); // stencil: overlapping folds shade only once
      gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      gl.uniform1f(U.shadow, 1);
      gl.drawArrays(gl.TRIANGLES, flat, total - flat);
      gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST);
      gl.uniform1f(U.shadow, 0);
      gl.drawArrays(gl.TRIANGLES, flat, total - flat);
    }
    return total;
  }

  /* ---------- running ---------- */
  let running = true, last = 0, owed = 0;
  function frame(now) {
    if (!running) return;
    owed = Math.min(owed + Math.max(0, last ? now - last : 16), 34); last = now;
    if (started) {
      while (owed >= 8) {
        owed -= 8.33;
        if (hand && hand.coast) { // a flick keeps ripping for a moment after release
          hand.tx += hand.vx; hand.ty += hand.vy; hand.vx *= 0.97; hand.vy *= 0.97;
          if (--hand.coast === 0) { letGo(); }
        }
        step();
      }
    }
    if (hand && !hand.coast && hand.travel > short * 0.4 && !pieceAttached() && pointer
        && stuckAt(hand.x, hand.y, short * 0.1).length > 4) {
      const { x: gx, y: gy, dx, dy, tx, ty } = hand; // that strip is off: carry on with the next
      letGo();
      if (!finished && grab(gx, gy, dx, dy)) { hand.tx = tx; hand.ty = ty; }
    }
    if (!draw() && finished) { stop(); return; }
    requestAnimationFrame(frame);
  }
  const local = (e) => [e.clientX - ox, e.clientY - oy];
  function down(e) {
    if (finished || pointer) return;
    if (hand) letGo();
    if (finished) return;
    const [a, b] = local(e);
    pointer = { id: e.pointerId, x: a, y: b, time: e.timeStamp };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  }
  function move(e) {
    if (!pointer || e.pointerId !== pointer.id || finished) return;
    const [a, b] = local(e), dx = a - pointer.x, dy = b - pointer.y;
    if (!hand) {
      if (Math.hypot(dx, dy) < 5) return;
      // fast swipes can jump right over the paper, so look along the way
      const hops = Math.ceil(Math.hypot(dx, dy) / (cell * 2));
      for (let i = 0; i <= hops && !hand; i++) grab(pointer.x + dx * i / hops, pointer.y + dy * i / hops, dx, dy);
    }
    if (hand) {
      const ms = Math.max(4, e.timeStamp - pointer.time), k = Math.min(1, ms / 40);
      hand.vx += (dx / ms * 8.33 - hand.vx) * k; hand.vy += (dy / ms * 8.33 - hand.vy) * k;
      hand.tx = a; hand.ty = b;
    }
    pointer.x = a; pointer.y = b; pointer.time = e.timeStamp;
  }
  function up(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const idle = e.timeStamp - pointer.time;
    pointer = null;
    if (!hand) return;
    if (idle > 90) hand.vx = hand.vy = 0;
    const speed = Math.hypot(hand.vx, hand.vy), top = short * 0.09;
    if (speed > top) { hand.vx *= top / speed; hand.vy *= top / speed; }
    hand.coast = speed > 1 ? 34 : 2;
  }
  function resize() {
    fit();
    const [w, h] = place();
    // turned the phone: this sheet no longer fits, so let the page wrap a new one
    if (!finished && (Math.abs(w - W) > 2 || Math.abs(h - H) > 2)) { stop(); canvas.dispatchEvent(new Event('rewrap')); }
  }
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  for (const k in events) canvas.addEventListener(k, events[k]);
  addEventListener('resize', resize);
  function stop() {
    if (!running) return;
    running = false;
    for (const k in events) canvas.removeEventListener(k, events[k]);
    removeEventListener('resize', resize);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.deleteBuffer(buffer); gl.deleteTexture(texture); gl.deleteProgram(program);
  }
  fit();
  requestAnimationFrame(frame);
  return { unwrap: () => { if (hand) letGo(); unwrap(); }, stop };
}
