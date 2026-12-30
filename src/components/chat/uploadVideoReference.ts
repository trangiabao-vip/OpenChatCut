// /upload streams the entire body to disk and takes the extension from name.
export async function uploadVideoReference(file: File): Promise<{ path: string; thumbnail?: string }> {
  const response = await fetch('/upload?name=' + encodeURIComponent(file.name), {
    method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!response.ok) throw new Error('Upload HTTP ' + response.status);
  const { path } = await response.json();
  if (typeof path !== 'string' || !path.startsWith('/media/uploads/') || path.endsWith('.bin')) {
    throw new Error('Unsupported reference upload');
  }
  if (!file.type.startsWith('image/') || typeof createImageBitmap === 'undefined') return { path };
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { path, thumbnail: canvas.toDataURL('image/png') };
  } finally {
    bitmap.close();
  }
}
