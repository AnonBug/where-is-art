import { assetUrl, type Artwork, type ImageAsset } from "./atlas";

export function artworkDownload(
  work: Artwork,
  image: ImageAsset | undefined,
  artist: string,
) {
  if (
    !image ||
    image.publicationStatus === "review-required" ||
    (image.access && !image.access.download) ||
    (image.rights && !image.rights.download)
  )
    return undefined;
  const fullImage = image.delivery.kind === "image";
  const resource = fullImage ? image.delivery : image.preview;
  const format =
    resource.url.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "jpg";
  const subject =
    image.role === "whole"
      ? "全图"
      : image.role === "reference"
        ? "参考图"
        : "局部图";
  const label = fullImage
    ? `下载${image.role === "whole" ? "图片" : subject}`
    : `下载${subject}（低清）`;
  const filename = [
    work.title,
    artist.trim() || "作者待核实",
    image.role !== "whole" && image.label,
    !fullImage && "低清预览",
  ]
    .filter(Boolean)
    .join("-")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .trim()
    .replace(/[. ]+$/g, "");
  return {
    href: assetUrl(resource.url),
    filename: `${filename}.${format}`,
    label,
    description: `${resource.width} × ${resource.height} · ${format.toUpperCase()}`,
  };
}
