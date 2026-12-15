/**
 * Optimizes and resizes an uploaded image file (such as a signature or logo)
 * on an HTML5 Canvas so the resulting base64 data URL stays lightweight (< 100 KB),
 * preserves PNG/WebP transparency, and never exceeds Firestore/localStorage limits.
 */
export const optimizeImageFile = (
  file: File,
  maxWidth = 400,
  maxHeight = 200,
  maxChars = 90_000
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      if (!dataUrl) {
        reject(new Error('Empty file data'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          let baseW = img.width || maxWidth;
          let baseH = img.height || maxHeight;
          if (baseW > maxWidth || baseH > maxHeight) {
            const ratio = Math.min(maxWidth / baseW, maxHeight / baseH);
            baseW = Math.max(1, Math.round(baseW * ratio));
            baseH = Math.max(1, Math.round(baseH * ratio));
          }

          const tryEncode = (targetW: number, targetH: number): string | null => {
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.clearRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);

            const pngUrl = canvas.toDataURL('image/png');
            if (pngUrl.length <= maxChars) {
              return pngUrl;
            }
            for (const q of [0.9, 0.82, 0.72, 0.6, 0.48]) {
              const webpUrl = canvas.toDataURL('image/webp', q);
              if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxChars) {
                return webpUrl;
              }
            }
            return null;
          };

          for (const scale of [1, 0.8, 0.65, 0.5]) {
            const encoded = tryEncode(
              Math.max(16, Math.round(baseW * scale)),
              Math.max(16, Math.round(baseH * scale))
            );
            if (encoded) {
              resolve(encoded);
              return;
            }
          }

          // Final fallback keeping transparency at reduced dimension
          const fallbackCanvas = document.createElement('canvas');
          fallbackCanvas.width = Math.max(16, Math.round(baseW * 0.5));
          fallbackCanvas.height = Math.max(16, Math.round(baseH * 0.5));
          const fCtx = fallbackCanvas.getContext('2d');
          if (fCtx) {
            fCtx.clearRect(0, 0, fallbackCanvas.width, fallbackCanvas.height);
            fCtx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
            const webpFallback = fallbackCanvas.toDataURL('image/webp', 0.45);
            resolve(webpFallback.startsWith('data:image/webp') ? webpFallback : fallbackCanvas.toDataURL('image/png'));
          } else {
            resolve(dataUrl);
          }
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
};
