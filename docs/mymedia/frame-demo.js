const demo = document.querySelector('[data-frame-demo]');
if (demo) {
  const slides = [...demo.querySelectorAll('.frame-demo-slide')];
  const controls = demo.querySelector('.frame-demo-controls');
  const play = demo.querySelector('[data-frame-play]');
  const position = demo.querySelector('[data-frame-position]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let playing = !reducedMotion.matches;
  let visible = true;
  let timer;

  function show(index) {
    slides[current].classList.remove('is-current');
    slides[current].setAttribute('aria-hidden', 'true');
    current = (index + slides.length) % slides.length;
    slides[current].classList.add('is-current');
    slides[current].removeAttribute('aria-hidden');
    position.textContent = (current + 1) + ' / ' + slides.length;
  }

  function schedule() {
    clearTimeout(timer);
    play.textContent = playing ? 'Pause' : 'Play';
    if (!playing || !visible || document.hidden) return;
    timer = setTimeout(() => { show(current + 1); schedule(); }, 4000);
  }

  for (const [selector, offset] of [['[data-frame-prev]', -1], ['[data-frame-next]', 1]]) {
    demo.querySelector(selector).addEventListener('click', () => {
      playing = false;
      show(current + offset);
      schedule();
    });
  }
  play.addEventListener('click', () => { playing = !playing; schedule(); });
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) playing = false; schedule(); });
  document.addEventListener('visibilitychange', schedule);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(demo);
  }
  controls.hidden = false;
  schedule();
}
