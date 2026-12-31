export function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  const kb = value / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function loadImageWithElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => {},
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
    };
    img.src = url;
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          if (typeof bitmap.close === 'function') bitmap.close();
        },
      };
    } catch {
      return loadImageWithElement(file);
    }
  }
  return loadImageWithElement(file);
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressReceiptImage(file, { maxWidth = 1200, quality = 0.8 } = {}) {
  if (!(file instanceof Blob)) {
    throw new Error('Tệp ảnh không hợp lệ.');
  }

  const decoded = await decodeImage(file);
  try {
    const origW = decoded.width || 1;
    const origH = decoded.height || 1;
    const scale = origW > maxWidth ? maxWidth / origW : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ nén ảnh bằng Canvas.');
    }

    // Nền trắng để tránh ảnh PNG trong suốt bị đen khi nén sang WebP/JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    let outMime = 'image/webp';
    let ext = '.webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      outMime = 'image/jpeg';
      ext = '.jpg';
    }

    if (!blob) {
      throw new Error('Không thể nén ảnh hóa đơn.');
    }

    const originalName = typeof file.name === 'string' && file.name ? file.name : 'receipt';
    const baseName = originalName.replace(/\.[^.]+$/, '') || 'receipt';
    const compressedFile = new File([blob], `${baseName}${ext}`, { type: outMime });
    const originalSize = file.size || blob.size;
    const savedPercent =
      originalSize > 0 ? Math.max(0, Math.round(((originalSize - blob.size) / originalSize) * 100)) : 0;

    return {
      blob,
      file: compressedFile,
      mimeType: outMime,
      width: targetW,
      height: targetH,
      originalSize,
      compressedSize: blob.size,
      savedPercent,
    };
  } finally {
    decoded.cleanup();
  }
}
