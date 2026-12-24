import type { ImageSummary } from "./atlas";

export function frameRatio(ratio: number) {
  return Math.max(3 / 4, Math.min(2, ratio));
}

export function siblingPreview(url: string) {
  return url.replace(/\/thumb(?:-square)?\.webp$/, "/preview.webp");
}

// A legacy square crop can lose a horizontal or vertical composition.
// For exceptionally long scrolls the entire preview may be only 50px high:
// keep the sharper crop when the preview would need excessive enlargement.
export function prefersPreview(
  image: Pick<ImageSummary, "thumbnail" | "preview">,
  ratio: number,
) {
  const { thumbnail, preview } = image;
  if (!preview || !thumbnail.width || !thumbnail.height) return false;
  if (Math.abs((ratio * thumbnail.height) / thumbnail.width - 1) <= 0.02)
    return false;
  if (!preview.width || !preview.height) return true;
  const cover = frameRatio(ratio);
  return (
    Math.min(preview.width, preview.height * cover) >=
    Math.min(thumbnail.width, thumbnail.height * cover) * 0.75
  );
}
