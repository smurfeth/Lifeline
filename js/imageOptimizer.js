export function optimizeImage(file, imageLabel) {
  const label = imageLabel || 'image';
  const capitalizedLabel = label.charAt(0).toUpperCase() + label.slice(1);

  if (!file || !file.type.startsWith('image/')) {
    return Promise.reject(new Error(`Choose an image file to use as your ${label}.`));
  }
  if (file.size > 10 * 1024 * 1024) {
    return Promise.reject(new Error(`${capitalizedLabel}s must be 10 MB or smaller.`));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDimension = 192;
      const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');

      if (!context) {
        reject(new Error('Could not process this image. Try another photo.'));
        return;
      }

      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Could not process this image. Try another photo.'));
          return;
        }

        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the processed photo.'));
        reader.readAsDataURL(blob);
      }, 'image/jpeg', 0.72);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not open this image. Try another photo.'));
    };
    image.src = objectUrl;
  });
}
