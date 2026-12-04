import { useEffect, useRef, useState } from "react";
import type { Artwork, ImageAsset } from "../../domain/atlas";
import type { MediaSession } from "../../infrastructure/mediaSession";
import { artworkDownload } from "../../domain/artworkDownload";
import { trackDownload } from "../../infrastructure/analytics";
import { downloadImage } from "../../infrastructure/downloadImage";
import { Icon } from "../../shared/ui";
import s from "./ArtworkDownload.module.scss";

export function ArtworkDownload({
  work,
  artist,
  image,
  iconOnly = false,
  className = "",
  media,
}: {
  work: Artwork;
  artist: string;
  image?: ImageAsset;
  iconOnly?: boolean;
  className?: string;
  media?: MediaSession;
}) {
  const download = artworkDownload(work, image, artist);
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  useEffect(() => {
    setStatus("idle");
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [work.id, image?.id, download?.href]);
  if (!download) return null;
  async function save() {
    if (request.current || !download) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("loading");
    trackDownload(work);
    try {
      const allowed = async () => {
        if (media && image && !(await media.canSave(image)))
          throw new Error("这张图片暂不提供下载");
        controller.signal.throwIfAborted();
      };
      await allowed();
      await downloadImage(download, controller.signal, allowed);
      if (!controller.signal.aborted) setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }
  return (
    <a
      className={`${iconOnly ? s.iconDownload : s.download} ${className}`}
      href={download.href}
      download={download.filename}
      onClick={(event) => {
        event.preventDefault();
        void save();
      }}
      aria-busy={status === "loading"}
      aria-disabled={status === "loading"}
      aria-label={`${download.label}：${work.title} · ${image!.label}`}
      title={`${download.label} · ${download.description}`}
    >
      <Icon name="download" size={22} />
      {!iconOnly && (
        <span>
          <strong>{download.label}</strong>
          <small>{download.description}</small>
        </span>
      )}
      {status !== "idle" && (
        <span className={s.notice} role="status">
          {status === "loading" ? "正在准备下载…" : "下载失败，请点击重试。"}
        </span>
      )}
    </a>
  );
}
