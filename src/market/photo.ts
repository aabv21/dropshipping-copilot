/** Enough to recognize a product by, and small enough to keep with it. */
const LONGEST = 480;
/** The most the table takes. */
const MOST = 120_000;

/** A small copy of a picture, as text. Being drawn again leaves behind what cameras write inside a file, like the place. Fails if it isn't an image. */
export async function shrink(image: Blob | HTMLVideoElement): Promise<string> {
  const picture = await createImageBitmap(image);
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const pen = canvas.getContext('2d');
  if (pen === null) throw new Error('no canvas');
  // What is see-through would come out black.
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  for (const quality of [0.8, 0.6, 0.4, 0.2]) {
    const text = canvas.toDataURL('image/jpeg', quality);
    if (text.length <= MOST) return text;
  }
  throw new Error('too large');
}
