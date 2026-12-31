// Same-origin dedicated worker. Keep full-size pixels off the UI thread.
importScripts('./libheif-1.23.7.js');
const moduleReady = libheif();
self.onmessage = async ({data}) => {
  let api, decoder, images;
  try {
    api = await moduleReady;
    decoder = new api.HeifDecoder();
    images = decoder.decode(data);
    const photo = images.find(item => item.is_primary()) || images[0];
    const width = photo.get_width(), height = photo.get_height();
    if (!width || !height || width * height > 50000000) throw Error('dimensions');
    const pixels = new ImageData(width, height);
    new Uint32Array(pixels.data.buffer).fill(0xff000000);
    const result = await new Promise(resolve => photo.display(pixels, resolve));
    if (!result) throw Error('decode');
    const bitmap = await createImageBitmap(result);
    self.postMessage(bitmap, [bitmap]);
  } catch {
    self.postMessage(null);
  } finally {
    for (const image of images || []) image.free();
    if (decoder?.decoder) api.heif_context_free(decoder.decoder);
  }
};
