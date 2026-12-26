// Only pass a broad source and the fixed recipient flag to the creator.
const query = new URLSearchParams(location.search);
const creator = new URL('https://home.uubright.com/share');
if (query.get('utm_source') === 'google' && query.get('utm_medium') === 'cpc') {
  creator.searchParams.set('utm_source', 'google');
  creator.searchParams.set('utm_medium', 'cpc');
}
if (query.get('ref') === 'share_recipient') creator.searchParams.set('ref', 'share_recipient');

for (const link of document.querySelectorAll('[data-share-entry]')) {
  link.href = creator.href;
}

// Independent of optional Google Ads measurement. The shared module sends
// only allowlisted campaign fields, never the raw query or ad click IDs.
if (location.origin === creator.origin) {
  void import('/frame/guest-attribution.js')
    .then(({ trackVisit }) => trackVisit('guest_landing_visit'))
    .catch(() => {});
}

const measurement = document.querySelector('[data-ad-measurement]');
if (measurement && ['gclid', 'gbraid', 'wbraid'].some(field => query.has(field))) {
  void import('/frame/guest-ads.js').then(({ offerAdMeasurement }) =>
    offerAdMeasurement(measurement)).catch(() => {});
}

const demo = document.querySelector('.share-preview video');
const sample = document.querySelector('#sample');
if (demo && sample) {
  const count = event => {
    if (location.origin === creator.origin)
      void import('/frame/guest-attribution.js').then(({ ux }) => ux(event)).catch(() => {});
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  demo.addEventListener('playing', () => count('demo_started'), { once: true });
  demo.addEventListener('ended', () => count('demo_completed'), { once: true });
  if (!reduced && !navigator.connection?.saveData && 'IntersectionObserver' in window) {
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= .5 && !sample.open) {
        watch.disconnect();
        void demo.play().catch(() => {});
      }
    }, {threshold: .5});
    watch.observe(demo);
  }
  const photos = ['04-woodland-friends', '01-woodland-portrait', '05-woodland-trail'];
  const image = sample.querySelector('img');
  const play = sample.querySelector('#playSample');
  let index, timer, touch;
  function show(step) {
    clearTimeout(timer);
    index = (index + step + photos.length) % photos.length;
    image.src = '../media/woodland/' + photos[index] + '.jpg';
    image.alt = ['Friends on a woodland walk', 'Portrait in the woods', 'A forest trail'][index];
    sample.querySelector('#position').textContent = (index + 1) + ' of ' + photos.length;
    if (play.textContent === 'Pause') timer = setTimeout(() => show(1), 3500);
  }
  document.querySelector('.sample-toggle').onclick = () => {
    demo.pause();
    index = 0;
    play.textContent = reduced ? 'Play' : 'Pause';
    sample.showModal();
    show(0);
    count('sample_opened');
  };
  sample.onclose = () => clearTimeout(timer);
  sample.querySelector('#closeSample').onclick = () => sample.close();
  sample.querySelector('#prevSample').onclick = () => show(-1);
  sample.querySelector('#nextSample').onclick = () => show(1);
  play.onclick = () => {
    play.textContent = play.textContent === 'Play' ? 'Pause' : 'Play';
    show(0);
  };
  sample.onkeydown = e => {
    if (e.key === 'ArrowLeft') show(-1);
    if (e.key === 'ArrowRight') show(1);
  };
  image.ontouchstart = e => { touch = e.touches[0].clientX; };
  image.ontouchend = e => {
    const dx = e.changedTouches[0].clientX - touch;
    if (Math.abs(dx) > 45) show(dx < 0 ? 1 : -1);
  };
}
