export const MAX_FIREBASE_IMAGE_CHARS = 500_000;

/**
 * Reads and resizes/compresses an uploaded image onto a canvas so custom rugs,
 * wallpapers, duvet covers, TV screens, and 2D floorplan references stay lightweight
 * for Firebase Realtime Database (< 500KB).
 */
export function compressAndReadImage(
  file: File,
  onDone: (dataUrl: string, warning?: string) => void,
  maxDim = 1024
) {
  const reader = new FileReader();
  reader.onload = () => {
    const raw = typeof reader.result === 'string' ? reader.result : '';
    if (!raw) return;

    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || 512;
      const natH = img.naturalHeight || 512;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onDone(raw);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const mime = file.type === 'image/png' && raw.length < 300_000 ? 'image/png' : 'image/jpeg';
      let result = canvas.toDataURL(mime, 0.8);
      if (result.length > 420_000) {
        result = canvas.toDataURL('image/jpeg', 0.65);
      }
      if (result.length > 480_000) {
        const halfCanvas = document.createElement('canvas');
        halfCanvas.width = Math.max(1, Math.round(targetW * 0.65));
        halfCanvas.height = Math.max(1, Math.round(targetH * 0.65));
        const hctx = halfCanvas.getContext('2d');
        if (hctx) {
          hctx.drawImage(canvas, 0, 0, halfCanvas.width, halfCanvas.height);
          result = halfCanvas.toDataURL('image/jpeg', 0.62);
        }
      }

      const warn =
        result.length > MAX_FIREBASE_IMAGE_CHARS
          ? 'Compressed image still exceeds 500KB and will stay local only.'
          : undefined;
      onDone(result, warn);
    };
    img.onerror = () => onDone(raw);
    img.src = raw;
  };
  reader.readAsDataURL(file);
}
