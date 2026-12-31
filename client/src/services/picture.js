const SIZE = 128;

// Crops and shrinks a picture in the browser. This also drops hidden photo data such as location.
export async function smallPicture(file) {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error('That file is not a picture.');
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#fff'; // JPEG has no transparency
  draw.fillRect(0, 0, SIZE, SIZE);
  draw.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}