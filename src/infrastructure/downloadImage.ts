/** A same-origin blob lets the browser honor the filename for OSS images too. */
export async function downloadImage(
  { href, filename }: { href: string; filename: string },
  signal: AbortSignal,
  beforeSave?: () => Promise<void>,
) {
  const response = await fetch(href, { signal, credentials: "omit" });
  if (!response.ok)
    throw new Error(`Image download failed: ${response.status}`);
  const blob = await response.blob();
  signal.throwIfAborted();
  if (!blob.size || !blob.type.startsWith("image/"))
    throw new Error("The download response is not an image");
  await beforeSave?.();
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revoking immediately can race the browser's handoff to its download manager.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
