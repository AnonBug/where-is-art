import { useState } from "react";
import { assetUrl, type ImageSummary } from "../../domain/atlas";
import { siblingPreview } from "../../domain/feedFrame";
import { feedFrame, feedSource } from "../../infrastructure/feedImages";
import { IconButton } from "../../shared/ui";
import s from "./ViewerPreview.module.scss";

// The lightweight index normally lists just the thumbnail. Only anticipate
// sibling previews on our own media host. Detail metadata is authoritative.
export function previewSource(image?: ImageSummary) {
  if (!image) return;
  if (image.preview) return image.preview.url;
  const thumbnail = image.thumbnail.url;
  const preview = siblingPreview(thumbnail);
  if (
    preview !== thumbnail &&
    assetUrl(preview).startsWith(
      "https://assets.halfbvg.com/where-is-art/media/",
    )
  )
    return preview;
}

export function ViewerPreview({
  image,
  source = previewSource(image),
  hidden,
  onReady,
}: {
  image?: ImageSummary;
  source?: string;
  hidden?: boolean;
  onReady?: (width: number, height: number) => void;
}) {
  const [loaded, setLoaded] = useState<string>();
  const frame = image && feedFrame(image);
  const cover = frame?.preview
    ? feedSource(frame.preview, frame.ratio)
    : image?.thumbnail.url;
  return (
    <div className={s.preview} hidden={hidden} aria-hidden="true">
      {cover && cover !== source && (!source || loaded !== source) && (
        <img
          src={assetUrl(cover)}
          alt=""
          onError={({ currentTarget }) => {
            currentTarget.hidden = true;
          }}
        />
      )}
      {source && (
        <img
          key={source}
          hidden={loaded !== source}
          crossOrigin="anonymous"
          fetchPriority="high"
          src={assetUrl(source)}
          alt=""
          onLoad={({ currentTarget }) => {
            setLoaded(source);
            onReady?.(currentTarget.naturalWidth, currentTarget.naturalHeight);
          }}
        />
      )}
    </div>
  );
}

export function DetailLoading() {
  return (
    <span className={s.loading} role="status">
      高清图加载中…
    </span>
  );
}

export function ViewerStart({
  image,
  title,
  onBack,
}: {
  image?: ImageSummary;
  title: string;
  onBack: () => void;
}) {
  return (
    <div className={s.start} aria-label={title}>
      <ViewerPreview image={image} />
      <IconButton icon="back" label="退出看画" onClick={onBack} />
      <DetailLoading />
    </div>
  );
}
