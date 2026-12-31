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
  const picker = document.querySelector('#landingPicker');
  const actions = sample.querySelector('#personalActions');
  const next = sample.querySelector('#continueShare');
  const error = document.querySelector('#pickError');
  const note = sample.querySelector('#localNote');
  const fallback = sample.querySelector('#storageFallback');
  const title = sample.querySelector('#sample-title');
  const sampleLink = sample.querySelector('[data-share-entry]');
  const unavailable = sample.querySelector('#photoFallback');
  const close = sample.querySelector('#closeSample');
  const prev = sample.querySelector('#prevSample');
  const forward = sample.querySelector('#nextSample');
  const quality = sample.querySelector('#originalQuality');
  let sources = [], remaining = [], run = 0;
  let index, timer, touch, url;
  let files = [], counted = false, preparing = false;
  function release() {
    clearTimeout(timer);
    image.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  function show(step) {
    release();
    const length = files.length || photos.length;
    index = (index + step + length) % length;
    image.hidden = false;
    unavailable.hidden = true;

    image.onload = () => {
      if (files.length && !counted && sample.open) { counted = true; count('preview_viewed'); }
    };
    image.onerror = () => {
      if (files.length) count('preview_failed'); image.hidden = true; unavailable.hidden = false; };
    if (files.length) {
      url = URL.createObjectURL(files[index]);
      image.alt = 'Selected photo ' + (index + 1);
      image.src = url;
    } else {
      image.alt = ['Friends on a woodland walk', 'Portrait in the woods', 'A forest trail'][index];
      image.src = '../media/woodland/' + photos[index] + '.jpg';
    }
    sample.querySelector('#position').textContent = (index + 1) + ' of ' + length;
    prev.hidden = forward.hidden = play.hidden = length === 1;
    if (length > 1 && play.textContent === 'Pause') timer = setTimeout(() => show(1), 3500);
  }
  function openPreview(selection) {
    demo.pause();
    files = selection;
    counted = false;
    index = 0;
    title.textContent = files.length ? 'Your preview' : 'A walk in the woods';
    actions.hidden = !files.length;
    sampleLink.hidden = !!files.length;
    note.textContent = 'Only on this device. No account required.';
    sample.querySelector('#batchNote').textContent = '';
    fallback.hidden = true;
    play.textContent = reduced ? 'Play' : 'Pause';
    sample.showModal();
    show(0);
    if (!files.length) count('sample_opened');
  }
  document.querySelector('.sample-toggle').onclick = () => openPreview([]);
  sample.onclose = () => { if (!sample.open) { release(); files = []; sources = []; remaining = []; run++; } };
  sample.oncancel = event => { if (close.disabled) event.preventDefault(); };
  close.onclick = () => sample.close();
  prev.onclick = () => show(-1);
  forward.onclick = () => show(1);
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
  // Keep the standard creator links on mirrors and older browsers.
  if (location.origin === creator.origin && sample.showModal && URL.createObjectURL) {
    for (const link of document.querySelectorAll('[data-share-entry]')) {
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        if (preparing) return;
        if (sample.open) sample.close();
        demo.pause();
        error.textContent = '';
        picker.click();
        count('picker_opened');
      };
    }
  }
  picker.onchange = async () => {
    const selected = [...picker.files];
    picker.value = '';
    if (!selected.length) return;
    count('photos_selected');
    const generation = ++run;
    sources = [];
    remaining = [];
    const early = selected.length <= 30 && selected.reduce((n,f) => n + f.size, 0) <= 250*1024*1024;
    quality.checked = false;
    next.textContent = 'Preparing photos…';
    quality.disabled = true;
    next.disabled = true;
    preparing = true;
    const demoButton = document.querySelector('.sample-toggle');
    demoButton.disabled = true;
    try {
      const { preparePhotos } = await import('./prepare.js?v=10');
      const batch = await preparePhotos(selected, count, text => {
        if (generation !== run || close.disabled) return;
        (sample.open ? sample.querySelector('#batchNote') : error).textContent = text;
      }, [], (ready, source, at) => {
        if (generation !== run) return;
        sources.push(source);
        remaining = selected.slice(at + 1);
        if (early && !close.disabled) {
          next.textContent = 'Continue to share';
          next.disabled = false;
        }
        if (sources.length === 1) {
          error.textContent = '';
          openPreview([ready]);
          if (early && remaining.length) note.textContent = 'Continue now to upload as photos are prepared, or wait to choose originals.';
        } else {
          files.push(ready);
          sample.querySelector('#position').textContent = (index + 1) + ' of ' + files.length;
          prev.hidden = forward.hidden = play.hidden = false;
          if (files.length === 2 && play.textContent === 'Pause')
            timer = setTimeout(() => show(1), 3500);
        }
      }, () => generation !== run || close.disabled);
      // The creator owns the encrypted tail once Continue is pressed. Do not
      // open more local image URLs in a document WebKit is tearing down.
      if (generation !== run || close.disabled) return;
      remaining = [];
      if (!batch.files.length) { error.textContent = batch.note; error.focus(); return; }
      const supported = sources.every(f => /image\/(jpeg|heic|heif)$/i.test(f.type) && f.size <= 20*1024*1024)
        && sources.reduce((n,f) => n + f.size, 0) <= 250*1024*1024;
      quality.disabled = close.disabled || !supported;
      sample.querySelector('#batchNote').textContent = batch.note;
      if (supported) note.textContent = 'Only on this device. Nothing uploads until you choose Upload.';
      else note.textContent = 'Originals require JPEG or HEIC up to 20 MB each and 250 MB total.';
    } catch {
      count('preview_failed');
      error.textContent = 'Could not prepare photos. Refresh and try again.';
    } finally {
      next.textContent = 'Continue to share';
      next.disabled = close.disabled;
      preparing = false;
      demoButton.disabled = false;
    }
  };
  quality.onchange = () => {
    note.textContent = quality.checked ? 'Originals may include location and camera details.' : 'Only on this device. No account required.';
  };
  next.onclick = async () => {
    if (!files.length || next.disabled) return;
    next.disabled = close.disabled = true;
    quality.disabled = true;
    note.textContent = 'Preparing photos on this device…';
    try {
      // Freeze a consistent prefix and tail. The remaining originals are
      // encrypted locally and are never submitted by the optimized path.
      await handoff(quality.checked ? [...sources] : [...files], [...files], [...remaining]);
      location.assign(creator.href);
    } catch {
      note.textContent = 'Couldn’t keep your selection in this browser. Try fewer photos or use the creator.';
      quality.disabled = preparing || remaining.length > 0 || !sources.every(f => /^image\/(jpeg|heic|heif)$/i.test(f.type) && f.size <= 20*1024*1024)
        || sources.reduce((n,f) => n + f.size, 0) > 250*1024*1024;
      fallback.href = creator.href;
      fallback.hidden = false;
      next.disabled = close.disabled = false;
    }
  };
  window.addEventListener('pagehide', () => {
    release();
    files = [];
    if (sample.open) sample.close();
    next.disabled = close.disabled = false;
  });
}

// Same single-use format as guest.js takePreview(). Only the tab holds the key.
async function handoff(files, previews, remaining) {
  const key = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, true, ['encrypt','decrypt']);
  const id = crypto.randomUUID();
  const photos = [];
  async function seal(metadata, blob) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Blob([JSON.stringify(metadata), '\n', blob]);
    const data = await crypto.subtle.encrypt({name:'AES-GCM',iv}, key, await body.arrayBuffer());
    return {iv,data};
  }
  for (const [index,file] of files.entries()) {
    const info = [file.name,file.type,file.lastModified];
    const entry = await seal(info, file);
    // Never persist a plaintext thumbnail, name or content hash.
    const img = new Image();
    const url = URL.createObjectURL(previews[index]);
    const canvas = document.createElement('canvas');
    try {
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      const thumb = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.8));
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
      if (thumb) entry.preview = await seal([...info,file.size,digest], thumb);
    } finally { URL.revokeObjectURL(url); canvas.width = canvas.height = 0; }
    photos.push(entry);
  }
  const pending = [];
  for (const file of remaining)
    pending.push(await seal([file.name,file.type,file.lastModified],file));
  const saved = JSON.stringify({id, fromLanding:true, key:await crypto.subtle.exportKey('jwk',key)});
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open('guest-preview', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve,reject) => {
      const tx = db.transaction('photos','readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore('photos').put({until:Date.now()+900000, photos, pending}, id);
    });
    sessionStorage.setItem('guest-preview-return', saved);
  } finally { db.close(); }
}
