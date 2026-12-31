import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../docs/mymedia/photo-sharing/prepare.js', import.meta.url));
const { preparePhotos } = await import('data:text/javascript;base64,' + source.toString('base64'));

test('previews a bounded copy before decoding later photos, retaining originals and skipping bad files', async t => {
  const order = [];
  const dimensions = [];
  const old = { Image:globalThis.Image, document:globalThis.document };
  t.after(() => Object.assign(globalThis, old));
  globalThis.Image = class {
    naturalWidth = 4032;
    naturalHeight = 3024;
    async decode() { order.push('decode'); }
  };
  globalThis.document = { createElement: () => ({
    getContext: () => ({fillRect(){}, drawImage(){}}),
    toBlob(cb) {
      dimensions.push([this.width, this.height]);
      cb(new Blob(['jpeg'], {type:'image/jpeg'}));
    },
  }) };
  const original = new File(['0000ftypheic0000'], 'phone.heic', {type:'image/heic'});
  const invalid = new File([], 'empty.jpg');
  const events = [];
  const batch = await preparePhotos([original, invalid, original], e=>events.push(e), ()=>{}, [], (copy, source) => {
    assert.equal(source, original);
    assert.equal(copy.type,'image/jpeg');
    order.push('preview');
  });
  assert.deepEqual(dimensions,[[2048,1536],[2048,1536]]);
  assert.deepEqual(order,['decode','preview','decode','preview']);
  assert.equal(batch.files.length,2);
  assert(events.includes('skip_empty'));
  assert.equal(original.type,'image/heic');
  let cancelled = false;
  const partial = await preparePhotos([original,original],()=>{},()=>{},[],()=>{cancelled=true},()=>cancelled);
  assert.equal(partial.files.length,1);
});
