import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "../../application/session";
import {
  artistLabel,
  type ImageSummary,
  type ArtworkSummary,
  type BrowseAtlas,
} from "../../domain/atlas";
import { ArtworkImage, EmptyState, Icon } from "../../shared/ui";
import {
  feedFrame,
  feedSource,
  measureFeedImage,
} from "../../infrastructure/feedImages";
import { frameRatio } from "../../domain/feedFrame";
import { useArtworkGrid } from "./useArtworkGrid";
import { useSavedScroll } from "./Catalog";
import s from "./ArtworkFeed.module.scss";

const PAGE_SIZE = 36;
function indexImages(images: BrowseAtlas["images"]) {
  const map = new Map<string, ImageSummary>();
  for (const image of images) {
    if (
      !map.has(image.artworkId) &&
      (image.role === "whole" || image.role === "reference")
    )
      map.set(image.artworkId, image);
  }
  return map;
}

export function BrowseHeader({
  title,
  caption,
  onCatalog,
  onSearch,
  onMap,
  onTopics,
}: {
  title: string;
  caption: string;
  onCatalog?: () => void;
  onSearch?: () => void;
  onMap?: () => void;
  onTopics?: () => void;
}) {
  return (
    <header className={s.header}>
      <div className={s.heading}>
        {onTopics && (
          <button className={s.back} onClick={onTopics}>
            <Icon name="back" size={14} />
            全部专题
          </button>
        )}
        <h1>{title}</h1>
        <p>{caption}</p>
      </div>
      <div className={s.actions}>
        {onCatalog && (
          <button onClick={onCatalog} data-open-catalog aria-label="打开目录">
            <Icon name="list" size={18} />
            <span>目录</span>
          </button>
        )}
        {onSearch && (
          <button onClick={onSearch} aria-label="搜索画作">
            <Icon name="search" size={18} />
            <span>搜索</span>
          </button>
        )}
        {onMap && (
          <button onClick={onMap} aria-label="查看当前作品地图">
            <Icon name="map" size={17} />
            <span>地图</span>
          </button>
        )}
      </div>
    </header>
  );
}

function ArtworkCover({
  image,
  eager,
}: {
  image?: ImageSummary;
  eager: boolean;
}) {
  const [frame, setFrame] = useState(() => image && feedFrame(image));
  const thumbnail = image?.thumbnail.url;
  return (
    <span
      className={`${s.image} ${s.cover}`}
      style={{ aspectRatio: frameRatio(frame?.ratio ?? 1) }}
    >
      <ArtworkImage
        src={
          frame?.preview ? feedSource(frame.preview, frame.ratio) : thumbnail
        }
        fallbackSrc={frame?.preview ? thumbnail : undefined}
        alt=""
        loading={eager ? "eager" : "lazy"}
        onLoad={({ currentTarget: img }) => {
          if (image && !feedFrame(image)) {
            setFrame(
              measureFeedImage(
                image,
                img.naturalWidth,
                img.naturalHeight,
                frame?.preview,
              ),
            );
          }
        }}
      />
    </span>
  );
}

export function ArtworkFeed({
  data,
  works,
  scope,
  onSelect,
}: {
  data: BrowseAtlas;
  works: ArtworkSummary[];
  scope: string;
  onSelect: (work: ArtworkSummary) => void;
}) {
  const scrollKey = `feed:${scope}`;
  const more = useRef<HTMLButtonElement>(null);
  const [limit, setLimit] = useState(
    () => useSession.getState().feedLimits[scope] ?? PAGE_SIZE,
  );
  const grid = useArtworkGrid(works, limit);
  const scroll = useSavedScroll(scrollKey);
  const images = useMemo(() => indexImages(data.images), [data.images]);
  const collections = useMemo(() => {
    const names = new Map(data.venues.map((venue) => [venue.id, venue.name]));
    const map = new Map<string, Set<string>>();
    for (const holding of data.holdings) {
      const name = names.get(holding.venueId);
      if (!name) continue;
      if (!map.has(holding.artworkId)) map.set(holding.artworkId, new Set());
      map.get(holding.artworkId)!.add(name);
    }
    return new Map([...map].map(([id, names]) => [id, [...names].join(" · ")]));
  }, [data.venues, data.holdings]);
  const loadMore = () =>
    setLimit((value) => Math.min(value + PAGE_SIZE, works.length));
  useEffect(() => {
    useSession.setState((state) => ({
      feedLimits: { ...state.feedLimits, [scope]: limit },
    }));
  }, [scope, limit]);
  useEffect(() => {
    if (!more.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { root: scroll.current, rootMargin: "300px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [limit, works.length, scroll]);
  return (
    <div ref={scroll} className={s.scroll} aria-label="作品列表">
      {!works.length && (
        <EmptyState
          title={scope === "favorites" ? "还没有收藏画作" : "当前范围暂无作品"}
        >
          {scope === "favorites" && (
            <p>在看图页点爱心，就能把喜欢的作品留在这里。</p>
          )}
        </EmptyState>
      )}
      <div ref={grid} className={s.grid}>
        {works.slice(0, limit).map((work, index) => {
          const image = images.get(work.id);
          return (
            <button
              className={s.card}
              key={work.id}
              data-artwork-id={work.id}
              onClick={() => onSelect(work)}
            >
              <ArtworkCover key={image?.id} image={image} eager={index < 6} />
              <span className={s.copy}>
                <strong>{work.title}</strong>
                <span>{artistLabel(data, work)}</span>
                <small>{collections.get(work.id)}</small>
              </span>
            </button>
          );
        })}
      </div>
      {limit < works.length ? (
        <button className={s.more} ref={more} onClick={loadMore}>
          加载更多作品
        </button>
      ) : (
        works.length > 0 && (
          <p className={s.end}>已展示全部 {works.length} 幅作品</p>
        )
      )}
    </div>
  );
}

export function TopicFeed({
  data,
  topicIds,
  onSelect,
}: {
  data: BrowseAtlas;
  topicIds: string[];
  onSelect: (id: string) => void;
}) {
  const scroll = useSavedScroll("feed:topics");
  const images = useMemo(() => indexImages(data.images), [data.images]);
  return (
    <div className={s.scroll} ref={scroll} aria-label="专题列表">
      <div className={s.grid}>
        {topicIds.map((id) => {
          const topic = data.topics.find((topic) => topic.id === id);
          if (!topic) return null;
          const cover = topic.artworkIds
            .map((id) => images.get(id))
            .find(Boolean);
          return (
            <button className={s.card} key={id} onClick={() => onSelect(id)}>
              <span className={s.image}>
                <ArtworkImage
                  src={cover?.thumbnail.url}
                  alt=""
                  loading="lazy"
                />
              </span>
              <span className={s.copy}>
                <strong>{topic.title}</strong>
                <span>{topic.description}</span>
                <small>{topic.artworkIds.length} 幅作品</small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
