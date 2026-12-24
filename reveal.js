(() => {
  const $ = (s) => document.querySelector(s);
  const scene = $('#stage'), rig = $('.rig'), button = $('#next'), note = $('#note');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const START = {
    '--open': 0, '--shift': 0, '--tilt': 1, '--lift': 0, '--gone': 0,
    '--bare': 0, '--aside': 0, '--final': 0, '--glint': 0,
  };

  // Turn a centre line into a knife cut: needle-point ends, uneven width, ragged edges.
  // Setting .p from 0 to 1 cuts it in, with the blade always at a sharp point.
  const SVG = 'http://www.w3.org/2000/svg';
  let seed = 11;
  const rand = () => { // seeded, so the box looks the same every time
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 * 2 - 1;
  };
  function makeCut(line) {
    const len = line.getTotalLength(), width = +line.dataset.w, STEP = 5;
    const count = Math.ceil(len / STEP);
    const entry = Math.min(45, len * 0.2), exit = Math.min(130, len * 0.38);
    const phase = rand() * 3, left = [], right = [], mid = [];
    for (let i = 0; i <= count; i++) {
      const at = len * i / count;
      const a = line.getPointAtLength(Math.max(0, at - 1)), b = line.getPointAtLength(Math.min(len, at + 1));
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
      const taper = Math.min(1, at / entry) ** 0.7 * Math.min(1, (len - at) / exit) ** 0.7;
      const swell = 0.86 + 0.14 * Math.sin(at / 83 + phase) + 0.08 * Math.sin(at / 29 + phase * 2);
      const half = width / 2 * taper * swell;
      const drift = Math.sin(at / 140 + phase) * 0.9;
      const x = (a.x + b.x) / 2 + nx * drift, y = (a.y + b.y) / 2 + ny * drift;
      const edge = () => half + rand() * 0.38 * taper + (rand() > 0.95 ? 0.9 * taper : 0);
      const l = edge(), r = edge();
      mid.push([x, y]);
      left.push([x + nx * l, y + ny * l]);
      right.push([x - nx * r, y - ny * r]);
    }
    const shapes = ['groove', 'cut'].map((name) => {
      const el = document.createElementNS(SVG, 'path');
      el.setAttribute('class', name);
      return el;
    });
    shapes[0].setAttribute('transform', 'translate(2 2)');
    const pt = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    let p = 0;
    return {
      len, shapes,
      get p() { return p; },
      set p(v) {
        p = v;
        const n = Math.round(v * count), tip = Math.min(n, 9);
        let d = '';
        if (n > 0) {
          const end = Math.max(1, n - (v < 1 ? tip : 0));
          d = 'M' + [...left.slice(0, end), mid[n], ...right.slice(0, end).reverse()].map(pt).join('L') + 'Z';
        }
        shapes.forEach((el) => el.setAttribute('d', d));
      },
    };
  }
  const lines = [...document.querySelectorAll('.cuts path')];
  const cuts = lines.map(makeCut);
  // all grooves go underneath, so crossings stay bright
  $('.cuts').replaceChildren(...cuts.map((c) => c.shapes[0]), ...cuts.map((c) => c.shapes[1]));

  // Fine light scratches across the lid, at right angles to the knife like the real box.
  // One drawing covers the whole lid, so there is no visible repeat.
  const marks = ['', '', '', ''];
  for (let i = 0; i < 1500; i++) {
    const x = (rand() + 1) * 780, len = 25 + (rand() + 1) ** 2 * 45;
    const y = (rand() + 1) * 240 - 50, lean = rand() * 1.2;
    marks[i % 4] += `M${x.toFixed(1)} ${y.toFixed(0)}l${lean.toFixed(1)} ${len.toFixed(0)}`;
  }
  const scoring = (size, turn) => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="${SVG}" ${size} preserveAspectRatio="none"><g fill="none" stroke="#e6cdbb" stroke-linecap="round" ${turn}>${
      marks.map((d, i) => `<path d="${d}" stroke-width="${[0.9, 1, 1.1, 1.3][i]}" opacity="${[0.04, 0.06, 0.085, 0.12][i]}"/>`).join('')
    }</g></svg>`)}")`;
  scene.style.setProperty('--scoring-flat', scoring('viewBox="0 0 1560 421"', ''));
  scene.style.setProperty('--scoring-upright', scoring('viewBox="0 0 421 1560"', 'transform="matrix(0 1 1 0 0 0)"'));

  // a glint of light passes over the foil logo every few seconds
  if (!calm) {
    gsap.fromTo('#shine', { attr: { x1: -500, x2: -100 } }, {
      attr: { x1: 1172, x2: 1572 },
      duration: 1.6, delay: 1.2, repeat: -1, repeatDelay: 3.4, ease: 'power1.inOut',
    });
  }

  let step = 0, busy = true;

  const showButton = (label) => {
    button.textContent = label;
    gsap.to(button, { autoAlpha: 1, duration: 0.5 });
    busy = false;
  };

  function play(build, label) {
    busy = true;
    gsap.to(button, { autoAlpha: 0, duration: 0.2 });
    const tl = gsap.timeline({ onComplete: () => showButton(label) });
    build(tl);
    if (calm) tl.progress(1);
  }

  // 0. a wrapped present: tear the paper off to get to the box (see wrap.js)
  const canvas = $('#paper');
  let paper = null;
  function wrap() {
    busy = true;
    $('.scene').append(rig);
    gsap.set(rig, { visibility: 'hidden' });
    gsap.set(scene, { ...START, '--tilt': 0 }); // flat on, so the paper lines up with the lid
    gsap.set([note, '.lid-text'], { autoAlpha: 0 });
    gsap.set(cuts, { p: 0 });
    const unwrapped = () => play(intro, 'Open it!');
    paper = wrapPresent(canvas, () => $('.lid-out').getBoundingClientRect(), () => {
      paper = null;
      canvas.style.pointerEvents = 'none'; // the last scraps are still falling
      unwrapped();
    }, () => gsap.to(button, { autoAlpha: 0, duration: 0.3 }));
    if (!paper) { gsap.set(scene, { autoAlpha: 1 }); unwrapped(); return; }
    canvas.style.pointerEvents = 'auto';
    // paper first, box second: fading them together lets the logo show through the paper
    gsap.fromTo(canvas, { autoAlpha: 0 }, { autoAlpha: 1, duration: calm ? 0 : 0.6, overwrite: true });
    gsap.fromTo(scene, { autoAlpha: 0 }, { autoAlpha: 1, duration: calm ? 0 : 0.4, delay: calm ? 0 : 0.65, overwrite: true });
    showButton('Tear it open!');
  }
  canvas.addEventListener('rewrap', wrap);

  // 1. the sketch is cut into the closed lid, one slash at a time
  function intro(tl) {
    tl.to(scene, { '--tilt': 1, duration: 1.1, ease: 'power2.inOut' }, 0);
    let at = 1.1;
    cuts.forEach((cut) => {
      const duration = 0.2 + cut.len / 2600;
      tl.to(cut, { p: 1, duration, ease: 'power2.inOut' }, at);
      at += duration * 0.85;
    });
    tl.to('.lid-text', { autoAlpha: 1, duration: 0.8 }, at + 0.1);
  }

  // 2. the lid swings open
  function open(tl) {
    gsap.set(rig, { visibility: 'inherit' });
    tl.to(scene, { '--shift': 1, '--tilt': 0.35, duration: 1.7, ease: 'power2.inOut' }, 0)
      .to(scene, { '--open': 1, duration: 1.9, ease: 'power2.inOut' }, 0.1);
  }

  // 3. knife lifts out, the box drops away, the sheath slides off
  function unsheathe(tl) {
    $('#above').append(rig);
    tl.to(scene, { '--lift': 1, duration: 0.9, ease: 'power2.out' }, 0)
      .to(scene, { '--gone': 1, duration: 1.1, ease: 'power2.in' }, 0.6)
      .to(scene, { '--shift': 0, '--tilt': 0, duration: 1, ease: 'power2.inOut' }, 1)
      .to(scene, { '--bare': 1, duration: 1.7, ease: 'power3.inOut' }, 2)
      .to(scene, { '--glint': 1, duration: 1.3, ease: 'power1.inOut' }, 3.2)
      .to(scene, { '--aside': 1, duration: 0.6, ease: 'none' }, 4.2)
      .to(scene, { '--final': 1, duration: 1.5, ease: 'power3.inOut' }, 4.5)
      .to(scene, { '--bare': 0, duration: 1.2, ease: 'power3.out' }, 4.9)
      .set(note, { autoAlpha: 1 }, 5.6)
      .from(note.children, { autoAlpha: 0, y: 14, duration: 0.8, stagger: 0.25 }, 5.6);
  }

  // 4. try the knife out on some fruit (see game.js)
  const playButton = $('#play'), arena = $('#game'), result = $('#result'), hint = $('#hint');
  const showFinale = (on) => {
    document.body.classList.toggle('finished', on);
    gsap.to(playButton, { autoAlpha: on ? 1 : 0, duration: on ? 0.5 : 0.2, overwrite: true });
  };
  const game = fruitGame({
    canvas: arena.querySelector('canvas'), knife: $('.knife'), calm,
    onTick(score, seconds) {
      $('#score').textContent = score;
      $('#time').textContent = seconds;
      $('.time').classList.toggle('low', seconds <= 10);
    },
    onEnd(score) {
      let best = 0;
      try { best = +localStorage.getItem('best') || 0; localStorage.setItem('best', Math.max(best, score)); } catch { /* private browsing */ }
      result.querySelector('h2').textContent = `You scored ${score}!`;
      result.querySelector('p').textContent = score > best ? (best ? `New best! It was ${best}.` : 'That knife is sharp!') : `Your best is ${best}.`;
      arena.classList.add('over');
      gsap.to(result, { autoAlpha: 1, duration: 0.4, overwrite: true });
    },
  });
  function startGame() {
    arena.classList.remove('over');
    gsap.to(result, { autoAlpha: 0, duration: 0.2, overwrite: true });
    gsap.fromTo(hint, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.5, delay: 2, overwrite: true });
    game.start();
  }
  const reveal = [scene, note, button, playButton];
  function enterGame() {
    if (busy) return;
    busy = true;
    gsap.to(reveal, { autoAlpha: 0, duration: 0.4, overwrite: true });
    gsap.to(arena, { autoAlpha: 1, duration: 0.4, delay: 0.3, overwrite: true });
    startGame();
  }
  function leaveGame() {
    if (!game.running()) gsap.set(result, { autoAlpha: 0 });
    game.stop();
    gsap.to(arena, { autoAlpha: 0, duration: 0.3, overwrite: true });
    gsap.to(reveal, { autoAlpha: 1, duration: 0.5, delay: 0.25, overwrite: true, onComplete: () => { busy = false; } });
  }
  playButton.addEventListener('click', enterGame);
  $('#again').addEventListener('click', startGame);
  $('#quit').addEventListener('click', leaveGame);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && arena.style.visibility === 'inherit') leaveGame(); });

  const steps = [
    () => play(open, 'Take it out'),
    () => play((tl) => { unsheathe(tl); tl.call(showFinale, [true]); }, 'Watch again'),
    () => { step = -1; showFinale(false); wrap(); },
  ];
  function advance() {
    if (paper) { // the button does the tearing for you
      if (calm) paper.stop(); else paper.unwrap();
      if (calm) { paper = null; canvas.style.pointerEvents = 'none'; play(intro, 'Open it!'); }
      return;
    }
    if (busy) return;
    steps[step]();
    step += 1;
  }

  button.addEventListener('click', advance);
  // tapping the box works too, but only the button restarts it
  scene.addEventListener('click', () => { if (step < 2) advance(); });

  const images = [...document.images].map((i) => i.decode().catch(() => {}));
  // fade the stage, never .scene: opacity there flattens the 3D and puts the knife over the lid
  Promise.all(images).then(wrap);
})();
