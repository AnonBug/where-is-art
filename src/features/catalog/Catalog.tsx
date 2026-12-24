import { ARTIST_REGIONS, artistRegion } from "../../domain/artistRegions";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useSession } from "../../application/session";
import {
  artistLabel,
  artistWorkCounts,
  assetUrl,
  primaryImage,
  scopeWorks,
  workVenues,
  type ArtworkSummary,
  type BrowseAtlas,
  type Category,
} from "../../domain/atlas";
import { ArtworkImage, EmptyState, Icon, IconButton } from "../../shared/ui";
import s from "./Catalog.module.scss";
import { MiniAppEntry } from "../miniapp/MiniAppEntry";
import { AiSearch, useAiSearch } from "./AiSearch";
import searchStyles from "./AiSearch.module.scss";
import localDirectory from "../../../content/topic-directory.json";

export function ArtworkList({
  data,
  works,
  selected,
  onSelect,
  scrollKey,
  showVenues = false,
}: {
  data: BrowseAtlas;
  works: ArtworkSummary[];
  selected?: string;
  onSelect: (work: ArtworkSummary) => void;
  scrollKey: string;
  showVenues?: boolean;
}) {
  const ref = useSavedScroll(scrollKey);
  return (
    <div ref={ref} className={s.workList} aria-label="作品列表">
      {works.map((work) => (
        <button
          key={work.id}
          className={`${s.workRow} ${selected === work.id ? s.selected : ""}`}
          aria-current={selected === work.id ? "true" : undefined}
          onClick={() => onSelect(work)}
        >
          <span className={s.thumb}>
            <ArtworkImage
              src={primaryImage(data, work.id)?.thumbnail.url}
              alt=""
              loading="lazy"
            />
          </span>
          <span className={s.workCopy}>
            <strong>{work.title}</strong>
            <small>
              {artistLabel(data, work)} ·{" "}
              {data.artists.find((a) => a.id === work.artistIds[0])
                ?.category === "china"
                ? data.periods.find(
                    (period) =>
                      period.id ===
                      data.artists.find(
                        (artist) => artist.id === work.artistIds[0],
                      )?.periodId,
                  )?.name
                : data.artists.find((a) => a.id === work.artistIds[0])
                    ?.countryLabel}
            </small>
            {showVenues && workVenues(data, work.id).length > 0 && (
              <small>
                {workVenues(data, work.id)
                  .map((venue) => venue.name)
                  .join(" · ")}
              </small>
            )}
          </span>
          <Icon name="chevron" size={16} />
        </button>
      ))}
    </div>
  );
}
export function useSavedScroll(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = useSession.getState().scroll[key] ?? 0;
    return () => {
      useSession.getState().saveScroll(key, el.scrollTop);
    };
  }, [key]);
  return ref;
}
interface Props {
  data: BrowseAtlas;
  scope: string;
  topicId: string | null;
  selected?: string;
  onTab: (tab: Category) => void;
  onArtist: (id: string) => void;
  onTopic: (id: string) => void;
  onBack: () => void;
  onMap: () => void;
  onWork: (work: ArtworkSummary) => void;
  onSearchWork?: (work: ArtworkSummary) => void;
  searchRevision?: string;
  compact: boolean;
  favoriteWorks?: ArtworkSummary[];
  storageError?: boolean;
  navigationOnly?: boolean;
  onMiniApp?: () => void;
  onClose?: () => void;
}
export function Catalog({
  data,
  scope,
  topicId,
  selected,
  onTab,
  onArtist,
  onTopic,
  onBack,
  onMap,
  onWork,
  onSearchWork = onWork,
  searchRevision,
  compact,
  favoriteWorks = [],
  storageError = false,
  navigationOnly = false,
  onMiniApp,
  onClose,
}: Props) {
  const searchOpen = useAiSearch((state) => state.open);
  const tab = useSession((state) => state.tab);
  const expanded = useSession((state) => state.expanded[tab]);
  const artistCounts = useMemo(() => artistWorkCounts(data), [data]);
  const directoryArtists = data.artists.filter(
    (artist) =>
      artist.directoryVisible !== false && artistRegion(artist) === tab,
  );
  const directoryTopics = (data.directoryTopicIds ?? localDirectory.topicIds)
    .map((id) => data.topics.find((topic) => topic.id === id))
    .filter((topic) => topic !== undefined);
  const topic = data.topics.find((t) => t.id === topicId);
  const topicWorks = topic ? scopeWorks(data, `topic:${topic.id}`) : [];
  const scrollRef = useSavedScroll(`catalog:${tab}`);
  const alignedScope = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${tab}:${scope}`;
    if (
      !scope.startsWith("artist:") ||
      alignedScope.current === key ||
      useSession.getState().scroll[`catalog:${tab}`] !== undefined
    )
      return;
    // Reveal the artist once when opening a shared link, without moving the
    // directory again as the user opens or closes other folders.
    const target = scrollRef.current?.querySelector<HTMLElement>(
      'button[aria-current="true"]',
    );
    if (target) {
      target.scrollIntoView?.({ block: "nearest" });
      alignedScope.current = key;
    }
  }, [scope, tab, expanded, scrollRef]);
  return (
    <aside className={s.catalog} aria-label="名画目录">
      <div className={s.brand}>
        <img src={assetUrl("brand/logo.png")} alt="珍珠耳环猫 Logo" />
        <span>看会儿画</span>
        {onClose ? (
          <IconButton icon="close" label="关闭目录" onClick={onClose} />
        ) : (
          compact &&
          !navigationOnly && (
            <IconButton icon="map" label="查看当前分布" onClick={onMap} />
          )
        )}
      </div>
      {searchOpen ? (
        <AiSearch
          data={data}
          revision={searchRevision}
          onSelect={onSearchWork}
        />
      ) : (
        <>
          <button
            className={searchStyles.entry}
            onClick={() => useAiSearch.setState({ open: true })}
          >
            <Icon name="search" size={14} />
            <span>描述你想找的画</span>
            <small>AI 搜索</small>
          </button>
          <nav className={s.tabs} aria-label="目录分类">
            {(
              [
                ...ARTIST_REGIONS,
                ["topics", "专题"],
                ["favorites", "收藏"],
              ] as const
            ).map(([id, name]) => (
              <button
                key={id}
                aria-label={id === "favorites" ? "我的收藏" : undefined}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => onTab(id)}
                className={tab === id ? s.activeTab : ""}
              >
                {name}
              </button>
            ))}
          </nav>
          {navigationOnly && tab === "favorites" ? (
            <div className={s.directoryIntro}>
              <p>收藏保存在当前浏览器，清除网站数据后会移除。</p>
              {storageError && (
                <p role="status">
                  浏览器未允许保存，收藏仅在本次打开期间保留。
                </p>
              )}
            </div>
          ) : tab === "favorites" ? (
            <>
              <div className={s.topicHeader}>
                <div>
                  <h1>我的收藏</h1>
                  {favoriteWorks.length > 0 && (
                    <IconButton
                      icon="map"
                      label="查看收藏作品分布"
                      onClick={onMap}
                    />
                  )}
                </div>
                <p>{favoriteWorks.length} 幅作品 · 最近收藏在前</p>
                <p>仅保存在当前浏览器，清除网站数据后会移除。</p>
                {storageError && (
                  <p role="status">
                    浏览器未允许保存，收藏仅在本次打开期间保留。
                  </p>
                )}
              </div>
              {favoriteWorks.length ? (
                <ArtworkList
                  data={data}
                  works={favoriteWorks}
                  selected={selected}
                  onSelect={onWork}
                  scrollKey="favorites"
                />
              ) : (
                <EmptyState title="还没有收藏画作">
                  <p>在作品信息或大图浏览中点爱心，即可收录到这里。</p>
                </EmptyState>
              )}
            </>
          ) : tab === "topics" && topic && !navigationOnly ? (
            <>
              <div className={s.topicHeader}>
                <button className={s.backText} onClick={onBack}>
                  <Icon name="back" size={17} />
                  返回专题
                </button>
                <div>
                  <h1>{topic.title}</h1>
                  <IconButton
                    icon="map"
                    label="查看专题整体分布"
                    onClick={onMap}
                  />
                </div>
                <p>{topicWorks.length} 幅作品</p>
              </div>
              <ArtworkList
                data={data}
                works={topicWorks}
                showVenues
                selected={selected}
                onSelect={onWork}
                scrollKey={`topic:${topic.id}`}
              />
            </>
          ) : (
            <div ref={scrollRef} className={s.directory}>
              {tab !== "china" && tab !== "topics" && (
                <div className={s.directoryIntro}>
                  <h2>时期与流派</h2>
                  <p>
                    按主要艺术时期与流派归类；年代为约略范围，流派之间存在交叉。
                  </p>
                </div>
              )}
              {tab === "topics"
                ? directoryTopics.map((topic) => (
                    <button
                      key={topic.id}
                      className={`${s.topic} ${topic.id === topicId ? s.selected : ""}`}
                      aria-current={topic.id === topicId ? "true" : undefined}
                      onClick={() => onTopic(topic.id)}
                    >
                      <span>
                        <strong>{topic.title}</strong>
                        <small>{topic.description}</small>
                      </span>
                      <Icon name="chevron" size={18} />
                    </button>
                  ))
                : data.periods
                    .filter((period) =>
                      directoryArtists.some(
                        (artist) => artist.periodId === period.id,
                      ),
                    )
                    .map((period) => (
                      <section key={period.id} className={s.period}>
                        <button
                          className={s.periodHeading}
                          aria-expanded={expanded?.includes(period.id) ?? false}
                          onClick={() => {
                            useSession.getState().togglePeriod(tab, period.id);
                          }}
                        >
                          <Icon
                            name={
                              expanded?.includes(period.id) ? "down" : "chevron"
                            }
                            size={13}
                          />
                          <span className={s.folderIcon}>
                            <Icon name="folder" size={18} />
                          </span>
                          <span className={s.periodCopy}>
                            <strong>{period.name}</strong>
                            <small>{period.dateLabel}</small>
                          </span>
                        </button>
                        {expanded?.includes(period.id) && (
                          <div className={s.artists}>
                            {directoryArtists
                              .filter((artist) => artist.periodId === period.id)
                              .map((artist) => (
                                <button
                                  key={artist.id}
                                  className={`${s.artist} ${scope === `artist:${artist.id}` ? s.selected : ""}`}
                                  aria-current={
                                    scope === `artist:${artist.id}`
                                      ? "true"
                                      : undefined
                                  }
                                  onClick={() => onArtist(artist.id)}
                                >
                                  <Icon name="artist" size={15} />
                                  <span className={s.artistCopy}>
                                    <strong>{artist.name}</strong>
                                    <small>
                                      {artist.lifeLabel}
                                      {tab !== "china" &&
                                        ` · ${artist.countryLabel}`}
                                    </small>
                                  </span>
                                  <span className={s.artistCount}>
                                    {artistCounts.get(artist.id) ?? 0} 幅
                                  </span>
                                </button>
                              ))}
                          </div>
                        )}
                      </section>
                    ))}
            </div>
          )}
        </>
      )}
      <footer className={s.registration}>
        {!searchOpen && onMiniApp && <MiniAppEntry onClick={onMiniApp} />}
        <a
          href="https://beian.miit.gov.cn/"
          target="_blank"
          rel="noopener noreferrer"
        >
          豫ICP备2026061510号-1
        </a>
      </footer>
    </aside>
  );
}
