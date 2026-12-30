// /upload streams the entire body to disk and takes the extension from name.
export async function uploadVideoReference(file: File): Promise<{ path: string }> {
  const response = await fetch('/upload?name=' + encodeURIComponent(file.name), {
    method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!response.ok) throw new Error('Upload HTTP ' + response.status);
  const { path } = await response.json();
  if (typeof path !== 'string' || !path.startsWith('/media/uploads/') || path.endsWith('.bin')) {
    throw new Error('Unsupported reference upload');
  }
  return { path };
}
