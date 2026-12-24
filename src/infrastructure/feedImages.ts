import { siblingPreview, prefersPreview } from "../domain/feedFrame";
import {
  assetUrl,
  type CatalogIndex,
  type ImageSummary,
} from "../domain/atlas";

type FeedSizes = {
  detailBase: string;
  ratios: number[];
  exceptions: Record<number, string>;
};
type Frame = { ratio: number; preview?: string };

// The delivery index omits dimensions. Production builds can supply these
// separately, pinned to the exact same release and image order.
const [loadSizes] = Object.values(
  import.meta.glob<FeedSizes>("../../output/feed-sizes.json", {
    import: "default",
  }),
);
const frames = new WeakMap<ImageSummary, Frame>();

// Fetch concurrently with the catalog. Missing sizes must never block browsing.
let sizes: FeedSizes | undefined;
loadSizes?.()
  .then((data) => {
    sizes = data;
  })
  .catch(() => {});

export function rememberFeedSizes(
  index: Pick<CatalogIndex, "detailBase" | "images">,
  source = sizes,
) {
  if (
    !source ||
    source.detailBase !== index.detailBase ||
    source.ratios.length !== index.images.length
  )
    return;
  // Do this before supplemental images and visibility filtering change order.
  index.images.forEach((image, i) => {
    const value = source.ratios[i];
    frames.set(image, {
      ratio: Math.abs(value) / 100,
      preview:
        value < 0
          ? (source.exceptions[i] ?? siblingPreview(image.thumbnail.url))
          : undefined,
    });
  });
}

export function feedFrame(image: ImageSummary): Frame | undefined {
  const saved = frames.get(image);
  if (saved) return saved;
  // Supplemental images already carry their original dimensions.
  const { width, height, preview } = image;
  if (!width || !height) return;
  const ratio = width / height;
  return {
    ratio,
    preview: prefersPreview(image, ratio) ? preview?.url : undefined,
  };
}

// Newer independently published catalogs may have no build-time sizes.
// Remember the decoded size for subsequent visits, including scroll restoration.
export function measureFeedImage(
  image: ImageSummary,
  width: number,
  height: number,
  loadedPreview?: string,
) {
  const saved = feedFrame(image);
  if (saved || !width || !height) return saved;
  const thumbnail = image.thumbnail.url;
  const preview = siblingPreview(thumbnail);
  if (
    !loadedPreview &&
    width === height &&
    preview !== thumbnail &&
    assetUrl(preview).startsWith("https://assets.halfbvg.com/where-is-art/")
  ) {
    return { ratio: 1, preview };
  }
  const frame = { ratio: width / height, preview: loadedPreview };
  frames.set(image, frame);
  return frame;
}

export function feedSource(preview: string, ratio: number) {
  const url = assetUrl(preview);
  if (
    !url.startsWith("https://assets.halfbvg.com/where-is-art/") ||
    /[?#]/.test(url)
  )
    return preview;
  // Preserve enough detail for the central portion of a very long scroll.
  const size = ratio > 3 || ratio < 0.4 ? 1280 : 640;
  return (
    url + `?x-oss-process=image/resize,m_lfit,w_${size},h_${size}/format,webp`
  );
}
