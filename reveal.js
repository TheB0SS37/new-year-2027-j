(() => {
  const $ = (s) => document.querySelector(s);
  const scene = $('#stage'), rig = $('.rig'), button = $('#next'), note = $('#note');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const START = {
    '--open': 0, '--shift': 0, '--tilt': 1, '--lift': 0, '--gone': 0,
    '--bare': 0, '--aside': 0, '--final': 0, '--glint': 0,
  };

  const strokes = [...document.querySelectorAll('.sketch path')];
  const guides = strokes.filter((p) => p.closest('.guide'));
  const ink = strokes.filter((p) => p.closest('.ink'));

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

  // 1. the sketch draws itself on the closed lid
  function intro(tl) {
    $('.scene').append(rig);
    gsap.set(rig, { visibility: 'hidden' });
    gsap.set(scene, START);
    gsap.set(note, { autoAlpha: 0 });
    strokes.forEach((p) => {
      const len = p.getTotalLength() + 2;
      gsap.set(p, { strokeDasharray: len, strokeDashoffset: len, autoAlpha: 0 });
    });
    const draw = (paths, at, duration, stagger) => {
      tl.set(paths, { autoAlpha: 1, stagger }, at)
        .to(paths, { strokeDashoffset: 0, duration, stagger, ease: 'power2.inOut' }, at);
    };
    // fade the stage, never .scene: opacity there flattens the 3D and puts the knife over the lid
    tl.fromTo(scene, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9 }, 0);
    draw(guides, 0.7, 0.6, 0.13);
    draw(ink, 1.7, 1.5, 0.35);
    tl.from('.lid-text', { autoAlpha: 0, duration: 0.8 }, 3.6);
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

  const steps = [
    () => play(open, 'Take it out'),
    () => play(unsheathe, 'Watch again'),
    () => { step = -1; play(intro, 'Open the box'); },
  ];
  function advance() {
    if (busy) return;
    steps[step]();
    step += 1;
  }

  button.addEventListener('click', advance);
  // tapping the box works too, but only the button restarts it
  scene.addEventListener('click', () => { if (step < 2) advance(); });

  const images = [...document.images].map((i) => i.decode().catch(() => {}));
  Promise.all(images).then(() => play(intro, 'Open the box'));
})();
