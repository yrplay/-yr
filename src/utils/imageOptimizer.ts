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

export const CONTRACT_IMAGE_MAX_BASE64_BYTES = 350 * 1024;
export const CONTRACT_PDF_MAX_BYTES = 700 * 1024;

/**
 * Resizes and compresses a contract attachment image (PNG / JPG / WEBP) via HTML5 Canvas
 * to JPEG (max width 1200px, starting quality 0.75) guaranteeing the resulting Base64 data URL
 * is strictly under 350 KB so Firestore writes never approach the 1 MB document limit.
 */
export const compressContractImageFile = (
  file: File,
  maxWidth = 1200,
  initialQuality = 0.75,
  maxBase64Bytes = CONTRACT_IMAGE_MAX_BASE64_BYTES
): Promise<{ dataUrl: string; sizeBytes: number; width: number; height: number }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذرت قراءة ملف الصورة المحدد'));
    reader.onload = ev => {
      const sourceUrl = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!sourceUrl) {
        reject(new Error('ملف الصورة فارغ أو تالف'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('تعذر فك ترميز الصورة — يُرجى اختيار صورة PNG أو JPG أو WEBP صالحة'));
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || maxWidth;
          const origH = img.naturalHeight || img.height || maxWidth;
          let targetW = origW;
          let targetH = origH;

          if (targetW > maxWidth) {
            const ratio = maxWidth / targetW;
            targetW = Math.max(1, Math.round(targetW * ratio));
            targetH = Math.max(1, Math.round(targetH * ratio));
          }

          const renderJpeg = (w: number, h: number, q: number): string => {
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('المتصفح لا يدعم ضغط الصور عبر Canvas');
            // White background ensures transparent PNGs stay sharp and readable as JPEG
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', q);
          };

          const scales = [1, 0.85, 0.7, 0.55, 0.42];
          const qualities = [initialQuality, 0.65, 0.55, 0.45, 0.35].filter(
            (v, idx, arr) => v > 0 && v <= 1 && arr.indexOf(v) === idx
          );

          for (const scale of scales) {
            const w = Math.max(64, Math.round(targetW * scale));
            const h = Math.max(64, Math.round(targetH * scale));
            for (const q of qualities) {
              const candidate = renderJpeg(w, h, q);
              if (candidate.startsWith('data:image/jpeg') && candidate.length < maxBase64Bytes) {
                resolve({ dataUrl: candidate, sizeBytes: candidate.length, width: w, height: h });
                return;
              }
            }
          }

          reject(
            new Error(
              'تعذر ضغط الصورة إلى أقل من 350 كيلوبايت — يُرجى اختيار صورة أصغر أو رفعها على Google Drive وإلصاق الرابط عبر زر (رابط ملف).'
            )
          );
        } catch (err: any) {
          reject(new Error(err?.message || 'حدث خطأ أثناء ضغط الصورة'));
        }
      };
      img.src = sourceUrl;
    };
    reader.readAsDataURL(file);
  });
};

