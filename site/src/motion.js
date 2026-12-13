// Bewegung auf der Startseite: Wort-Einblendung, Einblenden beim Scrollen, Tiefenwirkung im Startbild,
// Zähler, „Ein Tag mit Tuckly“ (festes Handy, wechselnde Ansicht). Ohne Bibliothek, respektiert „Bewegung reduzieren“.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Überschrift Wort für Wort (Text bleibt für Screenreader über aria-label erhalten)
  document.querySelectorAll('.split').forEach((h) => {
    const words = h.textContent.trim().split(/\s+/);
    h.textContent = '';
    words.forEach((word, i) => {
      const w = document.createElement('span');
      w.className = 'w';
      w.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.textContent = word;
      inner.style.setProperty('--i', String(i));
      w.append(inner);
      h.append(w, i < words.length - 1 ? ' ' : '');
    });
    h.classList.add('ready');
  });

  // Kopfzeile bekommt beim Scrollen eine Linie
  const top = document.querySelector('.top');
  const onScroll = () => top && top.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Zähler von 0 hoch
  const count = (el) => {
    const end = Number(el.dataset.count);
    if (calm) { el.textContent = String(end); return; }
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 1200);
      el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  // Einblenden beim Scrollen, Geschwister leicht versetzt
  const reveal = document.querySelectorAll('[data-reveal]');
  reveal.forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
    const i = sibs.indexOf(el);
    if (i > 0) el.style.setProperty('--delay', `${Math.min(i, 6) * 70}ms`);
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      e.target.querySelectorAll('[data-count]').forEach(count);
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
  reveal.forEach((el) => io.observe(el));

  // Tiefenwirkung im Startbild (nur mit Maus)
  const stage = document.querySelector('[data-parallax]');
  if (stage && !calm && matchMedia('(pointer: fine)').matches) {
    stage.querySelectorAll('[data-depth]').forEach((el) => el.style.setProperty('--d', String(Number(el.dataset.depth) / 30)));
    const hero = stage.closest('section');
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      stage.style.setProperty('--mx', (((e.clientX - r.left) / r.width - 0.5) * 2 * 12).toFixed(2));
      stage.style.setProperty('--my', (((e.clientY - r.top) / r.height - 0.5) * 2 * 10).toFixed(2));
    });
    hero.addEventListener('pointerleave', () => { stage.style.setProperty('--mx', '0'); stage.style.setProperty('--my', '0'); });
  }

  // Ein Tag mit Tuckly: der Schritt in der Bildschirmmitte bestimmt die Ansicht im Handy
  const steps = [...document.querySelectorAll('.step')];
  const screens = [...document.querySelectorAll('[data-screen]')];
  const bar = document.querySelector('.progress span');
  const show = (n) => {
    steps.forEach((s) => s.classList.toggle('active', Number(s.dataset.step) === n));
    screens.forEach((s) => s.classList.toggle('on', Number(s.dataset.screen) === n));
    if (bar) bar.style.setProperty('--step', String(n));
  };
  if (steps.length) {
    const so = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) show(Number(e.target.dataset.step)); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach((s) => so.observe(s));
    show(0);
  }
});
