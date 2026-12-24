import { useEffect, useRef, useState } from "react";
import OpenSeadragon from "openseadragon";
import { useSession, type ImageView } from "../../application/session";
import {
  artistLabel,
  assetUrl,
  primaryImage,
  type Artwork,
  type ArtworkContext,
  type ArtworkSummary,
  type ImageSummary,
  type ImageAsset,
} from "../../domain/atlas";
import { IconButton } from "../../shared/ui";
import { ArtworkDownload } from "../artworks/ArtworkDownload";
import { ArtworkFavorite } from "../artworks/ArtworkFavorite";
import { DetailLoading, previewSource, ViewerPreview } from "./ViewerPreview";
import s from "./ArtworkViewer.module.scss";
const DOUBLE_CLICK_DELAY = 300;
const TAP_MOVE_TOLERANCE = 5;
interface Props {
  data: ArtworkContext;
  work: Artwork | ArtworkSummary;
  initialImage?: ImageSummary;
  contentFailure?: { message: string; retry: () => void };
  assetId?: string;
  compact: boolean;
  infoOpen: boolean;
  onBack: () => void;
  onInfo: () => void;
  onZoomIn?: () => void;
  onCanvasInteraction?: () => void;
  onAsset: (id: string) => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  storageError?: boolean;
}
export default function ArtworkViewer({
  data,
  work,
  initialImage,
  contentFailure,
  assetId,
  compact,
  infoOpen,
  onBack,
  onInfo,
  onZoomIn,
  onCanvasInteraction,
  onAsset,
  favorite = false,
  onToggleFavorite,
  storageError = false,
}: Props) {
  const images = data.images
    .filter((image) => image.artworkId === work.id)
    .sort((a, b) => a.order - b.order);
  const asset =
    images.find((image) => image.id === assetId) ?? primaryImage(data, work.id);
  const complete = "dateLabel" in work;
  const image = asset ?? (!complete ? initialImage : undefined);
  const imageId = image?.id;
  const preview = previewSource(image);
  const [decoded, setDecoded] = useState<{
    url: string;
    width: number;
    height: number;
  }>();
  const dimensions =
    asset?.delivery ??
    (decoded && decoded.url === preview ? decoded : undefined);
  const canOpen = Boolean(dimensions);
  const attachDetail = useRef<
    ((image: ImageAsset, retry?: boolean) => void) | null
  >(null);
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const viewer = useRef<OpenSeadragon.Viewer | null>(null);
  const [hasImage, setHasImage] = useState(false);
  const [hasDetail, setHasDetail] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(100);
  const [attempt, setAttempt] = useState(0);
  const [picker, setPicker] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const toggleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const suppressTap = useRef(false);
  const dragDistance = useRef(0);
  function cancelToggle() {
    clearTimeout(toggleTimer.current);
    toggleTimer.current = undefined;
  }
  function interactWithCanvas() {
    cancelToggle();
    setPicker(false);
    onCanvasInteraction?.();
  }
  useEffect(() => {
    setControlsHidden(false);
    setPicker(false);
  }, [work.id]);
  useEffect(() => {
    if (controlsHidden)
      (viewer.current?.canvas ?? stage.current)?.focus({ preventScroll: true });
  }, [controlsHidden]);
  useEffect(() => {
    setHasImage(false);
    setHasDetail(false);
    setError("");
    if (!stage.current || !dimensions || !preview || !imageId) return;
    let dead = false;
    let hasCanvasImage = false;
    let detail: OpenSeadragon.TiledImage | undefined;
    let detailFailed = false;
    const snapshotKey = `${work.id}:${imageId}`;
    const previous = useSession.getState().imageViews[snapshotKey];
    const v = OpenSeadragon({
      element: stage.current,
      // Both layers occupy one world unit. If metadata is still in flight,
      // start with the decoded preview without reopening on its arrival.
      tileSources: {
        width: dimensions.width,
        height: dimensions.height,
        tileSize: Math.max(dimensions.width, dimensions.height),
        minLevel: 0,
        maxLevel: 0,
        getTileUrl: () => assetUrl(preview),
      },
      showNavigationControl: false,
      showNavigator: false,
      // The observer below restores our saved framing after a size change.
      // Avoid applying the SDK's automatic resize scale a second time.
      autoResize: false,
      homeFillsViewer: false,
      visibilityRatio: 0.85,
      constrainDuringPan: true,
      maxZoomPixelRatio: asset?.quality === "standard" ? 1 : 1.5,
      minZoomImageRatio: 0.8,
      imageLoaderLimit: compact ? 3 : 6,
      maxImageCacheCount: compact ? 40 : 90,
      crossOriginPolicy: "Anonymous",
      // Share a single anonymous image request with the first frame. XHR
      // could reuse an opaque cached <img> response and lose the preview.
      loadTilesWithAjax: false,
      timeout: 15000,
      animationTime: 0.2,
      blendTime: 0.12,
      dblClickTimeThreshold: DOUBLE_CLICK_DELAY,
      clickDistThreshold: TAP_MOVE_TOLERANCE,
      gestureSettingsMouse: {
        scrollToZoom: true,
        clickToZoom: false,
        dblClickToZoom: true,
      },
      gestureSettingsTouch: {
        pinchToZoom: true,
        clickToZoom: false,
        dblClickToZoom: true,
        flickEnabled: false,
      },
      viewportMargins: {
        top: compact ? 84 : 70,
        bottom: 88,
        left: 16,
        right: 16,
      },
    });
    viewer.current = v;
    v.addHandler("canvas-click", (event) => {
      cancelToggle();
      if (!event.quick || suppressTap.current) return;
      // Wait for the SDK's double-click window so zooming never flashes the UI.
      toggleTimer.current = setTimeout(() => {
        toggleTimer.current = undefined;
        if (!dead) setControlsHidden((hidden) => !hidden);
      }, DOUBLE_CLICK_DELAY);
    });
    v.addHandler("canvas-double-click", (event) => {
      cancelToggle();
      if (!event.shift) onZoomIn?.();
    });
    const suppressGestureTap = () => {
      suppressTap.current = true;
      cancelToggle();
    };
    v.addHandler("canvas-drag", ({ delta }) => {
      dragDistance.current += Math.hypot(delta.x, delta.y);
      if (dragDistance.current > TAP_MOVE_TOLERANCE) suppressGestureTap();
    });
    v.addHandler("canvas-pinch", (event) => {
      suppressGestureTap();
      if (event.distance > event.lastDistance) onZoomIn?.();
    });
    v.addHandler("canvas-scroll", (event) => {
      suppressGestureTap();
      if (event.scroll > 0) onZoomIn?.();
    });
    function updateZoomLimit() {
      // 100% means fit-to-window. Allow at least 400% even for small images,
      // while retaining the higher native-resolution limit of detailed works.
      // The runtime exposes this option, but @types omits it from Viewport.
      const viewport = v.viewport as OpenSeadragon.Viewport & {
        maxZoomLevel: number | undefined;
      };
      viewport.maxZoomLevel = undefined;
      viewport.maxZoomLevel = Math.max(
        viewport.getMaxZoom(),
        viewport.getHomeZoom() * 4,
      );
    }
    function capture(): ImageView | undefined {
      const item = v.world.getItemAt(0);
      if (!item) return;
      const size = item.getContentSize();
      const point = item.viewportToImageCoordinates(v.viewport.getCenter(true));
      return {
        x: point.x / size.x,
        y: point.y / size.y,
        // Save the displayed width, independent of the first layer's pixels.
        scale: item.viewportToImageZoom(v.viewport.getZoom(true)) * size.x,
        home:
          Math.abs(v.viewport.getZoom(true) / v.viewport.getHomeZoom() - 1) <
          0.015,
      };
    }
    function restore(state: ImageView) {
      const item = v.world.getItemAt(0);
      if (!item) return;
      if (state.home) {
        v.viewport.goHome(true);
        return;
      }
      const size = item.getContentSize();
      v.viewport.zoomTo(
        item.imageToViewportZoom(state.scale / size.x),
        undefined,
        true,
      );
      v.viewport.panTo(
        item.imageToViewportCoordinates(state.x * size.x, state.y * size.y),
        true,
      );
      v.viewport.applyConstraints(true);
    }
    function updateZoom() {
      if (dead) return;
      setZoom(
        Math.round((v.viewport.getZoom(true) / v.viewport.getHomeZoom()) * 100),
      );
    }
    function save() {
      if (dead) return;
      const state = capture();
      if (state) useSession.getState().saveImageView(snapshotKey, state);
      updateZoom();
    }
    const timer = setTimeout(() => {
      if (!dead && !hasCanvasImage) setError("画作加载较慢，可以稍候或重试。");
    }, 15000);
    let opened = false;
    let finished = false;
    let requested = false;
    let pending = asset;
    // The canvas and metadata can finish in either order. Attach the high
    // resolution layer exactly once, without resetting the live viewport.
    function loadDetail(image: ImageAsset, retry = false) {
      pending = image;
      if (!opened || (requested && !retry) || dead || image.id !== imageId)
        return;
      if (retry) {
        // Retrying the overlay must not take the interactive preview down.
        if (detail) v.world.removeItem(detail);
        detail = undefined;
        finished = false;
        detailFailed = false;
        setHasDetail(false);
        setError("");
      }
      requested = true;
      const delivery = image.delivery;
      v.addTiledImage({
        tileSource:
          delivery.kind === "dzi"
            ? assetUrl(delivery.url)
            : {
                type: "image",
                url: assetUrl(delivery.url),
                buildPyramid: false,
              },
        loadTilesWithAjax: true,
        x: 0,
        y: 0,
        width: 1,
        success: () => {
          if (dead) return;
          detail = v.world.getItemAt(1);
          updateZoomLimit();
        },
        error: () => {
          if (!dead)
            setError(
              hasCanvasImage
                ? "高清图暂时无法加载，可继续浏览预览。"
                : "高清图暂时无法加载，请重试。",
            );
        },
      });
    }
    attachDetail.current = loadDetail;
    v.addHandler("open", () => {
      if (dead) return;
      updateZoomLimit();
      if (previous) restore(previous);
      else v.viewport.goHome(true);
      save();
      opened = true;
      if (pending) loadDetail(pending);
    });
    v.addHandler("update-viewport", () => {
      if (dead) return;
      updateZoom();
      if (finished) return;
      // Failed requests can count as fully loaded. Only remove the poster
      // once the renderer has actually painted an opaque frame.
      const ready = (layer?: OpenSeadragon.TiledImage) =>
        layer?.getFullyLoaded() &&
        layer.lastDrawn.some(({ tile }) => tile.loaded && tile.opacity === 1);
      const detailReady = !detailFailed && ready(detail);
      if (!hasCanvasImage && (detailReady || ready(v.world.getItemAt(0)))) {
        hasCanvasImage = true;
        clearTimeout(timer);
        setHasImage(true);
        setError((value) => (value.startsWith("画作加载较慢") ? "" : value));
      }
      if (detailReady) {
        finished = true;
        setHasDetail(true);
        setError("");
      }
    });
    v.addHandler("open-failed", () => {
      if (!dead) {
        clearTimeout(timer);
        setError("画作暂时无法加载，请重试。");
      }
    });
    v.addHandler("tile-load-failed", ({ tiledImage }) => {
      if (!dead && tiledImage === detail) {
        detailFailed = true;
        setError("部分高清细节未能加载，可继续浏览或重试。");
      }
    });
    v.addHandler("animation-finish", save);
    v.addHandler("canvas-drag-end", (event) => {
      if (event.pointerType !== "touch") return;
      // Stop at the displayed position instead of finishing the pan spring
      // after the finger lifts. Zoom animations keep their own spring.
      v.viewport.panTo(v.viewport.getCenter(true), true);
      v.viewport.applyConstraints(true);
      save();
    });
    const observer = new ResizeObserver(() => {
      const element = stage.current;
      if (!element || !element.clientWidth || !element.clientHeight) return;
      const state = capture();
      v.viewport.resize(
        new OpenSeadragon.Point(element.clientWidth, element.clientHeight),
        true,
      );
      updateZoomLimit();
      if (state) restore(state);
      v.forceRedraw();
    });
    observer.observe(stage.current);
    return () => {
      const state = capture();
      if (state) useSession.getState().saveImageView(snapshotKey, state);
      dead = true;
      clearTimeout(timer);
      cancelToggle();
      observer.disconnect();
      v.destroy();
      viewer.current = null;
      attachDetail.current = null;
    };
    // A new delivery for the same image must not destroy a gesture in progress.
  }, [imageId, preview, canOpen, work.id, compact, attempt]);
  useEffect(() => {
    if (asset) attachDetail.current?.(asset);
  }, [asset]);
  useEffect(() => {
    if (!infoOpen) {
      root.current
        ?.querySelector<HTMLButtonElement>("button")
        ?.focus({ preventScroll: true });
    }
    // Opening/closing information must not steal focus during a canvas gesture.
  }, [work.id]);
  function retryLoad() {
    if (contentFailure) contentFailure.retry();
    else if (hasImage && asset && attachDetail.current)
      attachDetail.current(asset, true);
    else setAttempt((n) => n + 1);
  }
  function changeZoom(factor: number) {
    setPicker(false);
    const v = viewer.current;
    if (!v) return;
    if (factor > 1) onZoomIn?.();
    v.viewport.zoomBy(factor);
    v.viewport.applyConstraints();
  }
  return (
    <div
      ref={root}
      className={s.viewer}
      role="dialog"
      aria-modal={infoOpen ? undefined : true}
      aria-label={`欣赏${work.title}`}
      onPointerDownCapture={cancelToggle}
      onWheelCapture={cancelToggle}
      onKeyDown={(event) => {
        cancelToggle();
        if (controlsHidden && ["Escape", "Tab"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          setControlsHidden(false);
          requestAnimationFrame(() =>
            root.current?.querySelector<HTMLButtonElement>("button")?.focus(),
          );
          return;
        }
        if (!infoOpen && event.key === "Tab") {
          const controls = [
            ...(root.current?.querySelectorAll<HTMLElement>(
              "button:not(:disabled), a[href], select",
            ) ?? []),
          ].filter((el) => el.offsetParent !== null);
          const first = controls[0],
            last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <ViewerPreview
        key={imageId}
        image={initialImage?.id === imageId ? initialImage : image}
        source={preview}
        hidden={hasImage}
        onReady={(width, height) => {
          if (preview && !asset) setDecoded({ url: preview, width, height });
        }}
      />
      <div
        ref={stage}
        className={s.stage}
        role="group"
        aria-label="画作画布，单击隐藏或显示信息"
        tabIndex={-1}
        onPointerDownCapture={(event) => {
          suppressTap.current = event.isPrimary === false;
          dragDistance.current = 0;
          interactWithCanvas();
        }}
        onPointerCancelCapture={() => {
          suppressTap.current = true;
          interactWithCanvas();
        }}
        onWheelCapture={interactWithCanvas}
        onKeyDownCapture={(event) => {
          if (["Tab", "Escape"].includes(event.key)) return;
          interactWithCanvas();
          if (["Enter", " "].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) setControlsHidden((hidden) => !hidden);
          }
        }}
      />
      <div hidden={controlsHidden}>
        <header className={s.header}>
          <IconButton
            icon={compact ? "back" : "close"}
            label="退出看画"
            onClick={onBack}
          />
          <div>
            <h1>{work.title}</h1>
            {!compact && complete && (
              <p>
                {artistLabel(data, work)} · {work.dateLabel}
              </p>
            )}
          </div>
          <div className={s.headerActions}>
            {onToggleFavorite && (
              <ArtworkFavorite
                title={work.title}
                favorite={favorite}
                onToggle={onToggleFavorite}
                iconOnly
              />
            )}
            {complete && (
              <ArtworkDownload
                work={work}
                artist={artistLabel(data, work)}
                image={asset}
                media={data.media}
                iconOnly
              />
            )}
            <IconButton
              icon="info"
              label="查看作品信息"
              onClick={onInfo}
              data-viewer-info
            />
          </div>
        </header>
        {storageError && (
          <p className={s.storageNotice} role="status">
            浏览器未允许保存，收藏仅在本次打开期间保留。
          </p>
        )}
        {!hasDetail && !error && !contentFailure && (image || !complete) && (
          <DetailLoading />
        )}
        {complete && !asset && (
          <div className={s.error} role="status">
            暂无可用图像，可通过作品信息查看资料与收藏位置。
          </div>
        )}
        {(contentFailure || error) && (
          <div className={s.error} role="status">
            <span>{contentFailure?.message ?? error}</span>
            <button onClick={retryLoad}>重试</button>
          </div>
        )}
        {image && (
          <div className={s.toolbar}>
            <IconButton
              icon="minus"
              label="缩小画作"
              onClick={() => changeZoom(1 / 1.35)}
            />
            <span>{zoom}%</span>
            <IconButton
              icon="plus"
              label="放大画作"
              onClick={() => changeZoom(1.35)}
            />
            <i />
            <IconButton
              icon="expand"
              label="还原全图"
              onClick={() => {
                setPicker(false);
                viewer.current?.viewport.goHome();
              }}
            />
          </div>
        )}
        {images.length > 1 && (
          <div className={s.parts}>
            <button
              onClick={() => setPicker((value) => !value)}
              aria-expanded={picker}
            >
              {asset?.label}
              <span>⌃</span>
            </button>
            {picker && (
              <div className={s.picker} aria-label="选择全卷或高清局部">
                {images.map((image) => (
                  <button
                    key={image.id}
                    aria-current={asset?.id === image.id ? "true" : undefined}
                    onClick={() => {
                      onAsset(image.id);
                      setPicker(false);
                    }}
                  >
                    {image.label}
                  </button>
                ))}
                <p>包含全幅、分段、局部或题跋；每张图片不另计为作品。</p>
              </div>
            )}
          </div>
        )}
        {asset?.role === "reference" && (
          <span className={s.resolution}>局部参考图</span>
        )}
      </div>
    </div>
  );
}
