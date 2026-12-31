// Decode serially to avoid keeping a batch of full-resolution mobile photos in RAM.
const MB = 1024 * 1024;
const messages = {
  skip_type: 'unsupported format', skip_empty: 'empty file', skip_count: '30-photo limit',
  skip_size: 'too large to resize', skip_total: '250 MB limit',
  skip_decode: 'could not read image', skip_heic: 'HEIC conversion failed'
};

async function decode(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// Each decoder owns one worker and releases its heap when idle.
function createDecoder() {
  let worker, idle, previous = Promise.resolve();
  function dispose() {
    worker?.terminate();
    worker = null;
  }
  function bitmapFor(file) {
    const task = previous.then(async () => {
      clearTimeout(idle);
      const bytes = await file.arrayBuffer();
      worker ||= new Worker('/photo-sharing/heic-worker.js?v=1');
      return new Promise((resolve, reject) => {
        const fail = () => { clearTimeout(timer); dispose(); reject(Error('skip_heic')); };
        const timer = setTimeout(fail, 30000);
        worker.onerror = fail;
        worker.onmessage = ({data}) => {
          clearTimeout(timer);
          idle = setTimeout(dispose, 20000);
          if (data) resolve(data); else reject(Error('skip_heic'));
        };
        worker.postMessage(bytes, [bytes]);
      });
    });
    previous = task.then(() => {}, () => {});
    return task;
  }
  return bitmapFor;
}
const decoders = [createDecoder(), createDecoder()];

async function prepare(file, count, lane) {
  if (!file.size) throw Error('skip_empty');
  const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const magic = String.fromCharCode(...bytes);
  const jpeg = bytes[0] === 255 && bytes[1] === 216;
  const heic = /^....ftyp(heic|heix|hevc|hevx|mif1|msf1)/s.test(magic);
  if (!jpeg && !heic && !magic.startsWith('\x89PNG') && !/^RIFF....WEBP/s.test(magic))
    throw Error('skip_type');
  if (file.size > 100 * MB) throw Error('skip_size');
  let img;
  try { img = await decode(file); }
  catch {
    if (!heic) throw Error('skip_decode');
    try {
      img = await decoders[lane](file);
    } catch { throw Error('skip_heic'); }
  }
  if (jpeg && file.size <= MB && Math.max(img.naturalWidth, img.naturalHeight) <= 2048) return file;
  const canvas = document.createElement('canvas');
  try {
    const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
    const scale = Math.min(1, 2048 / Math.max(width, height),
      Math.sqrt(12000000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for (const quality of [.78,.72,.66]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',quality));
      if (!blob || blob.size > 450000 && quality > .66) continue;
      if (file.size > 20 * MB || scale < 1) count('photo_resized');
      if (!jpeg) count('photo_converted');
      return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified});
    }
    throw Error('skip_size');
  } finally { img.close?.(); canvas.width = canvas.height = 0; }
}

export async function preparePhotos(list, count, progress, existing = [], readyPhoto = () => {}, cancelled = () => false, lane = 0) {
  const files = [], skipped = new Map();
  let total = existing.reduce((sum,f)=>sum+f.size,0), changed = 0;
  for (const [i,file] of list.entries()) {
    if (cancelled()) break;
    progress('Preparing '+(i+1)+' of '+list.length+' on this device…');
    let ready;
    try {
      if (files.length + existing.length >= 30) throw Error('skip_count');
      ready = await prepare(file,count,lane);
      if (total + ready.size > 250 * MB) throw Error('skip_total');
      if (ready !== file) changed++;
      total += ready.size;
      files.push(ready);
    } catch (err) {
      const reason = Object.hasOwn(messages,err.message) ? err.message : 'skip_decode';
      skipped.set(reason,(skipped.get(reason)||0)+1);
      continue;
    }
    if (!cancelled()) readyPhoto(ready, file, i);
  }
  for (const reason of skipped.keys()) count(reason);
  const notes = [];
  if (skipped.size) notes.push('Skipped '+[...skipped].map(([reason,n])=>n+' ('+messages[reason]+')').join(', ')+'.');
  if (!files.length) notes.push('Try JPEG, PNG, WebP or HEIC.');
  if (changed) notes.push(changed+' optimized JPEG '+(changed===1?'copy':'copies')+'. Originals unchanged.');
  return {files, note:notes.join(' ')};
}
