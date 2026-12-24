import {
  artistRegion,
  isArtistRegion,
  normalizeRegion,
} from "../domain/artistRegions";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useContent } from "../infrastructure/useContent";
import { useArtworkContent } from "../infrastructure/useArtworkContent";
import { useSession } from "../application/session";
import { analyticsPage } from "../application/analyticsPage";
import { trackPage } from "../infrastructure/analytics";
import { useFavorites } from "../hooks/useFavorites";
import {
  assetUrl,
  primaryImage,
  scopeWorks,
  scopeLabel,
  type ArtworkSummary,
  type Category,
} from "../domain/atlas";
import { useCompact } from "../platform/usePlatform";
import { miniApp } from "../features/miniapp/config";
import { useMiniAppGuide } from "../features/miniapp/useMiniAppGuide";
import { Catalog } from "../features/catalog/Catalog";
import {
  ArtworkFeed,
  BrowseHeader,
  TopicFeed,
} from "../features/catalog/ArtworkFeed";
import { useAiSearch } from "../features/catalog/AiSearch";
import localDirectory from "../../content/topic-directory.json";
import { ViewerStart } from "../features/viewer/ViewerPreview";
import { ArtworkDetails } from "../features/artworks/ArtworkDetails";
import { ArtworkInfoPanel } from "../features/artworks/ArtworkInfoPanel";
import { EmptyState, Icon, IconButton } from "../shared/ui";
import s from "./AtlasApp.module.scss";
const AtlasMap = lazy(() => import("../features/map/AtlasMap"));
const ArtworkViewer = lazy(() => import("../features/viewer/ArtworkViewer"));
// RRP 58 was a second record of the existing Chicago painting. Keep shared
// links working after restoring the distinct Kassel RRP 82 to the catalog.
const canonicalArtworkId = (id: string | undefined) =>
  id === "rembrandt-rrp-58" ? "rembrandt-gold-chain" : id;
export function AtlasApp() {
  const { data, error, retry } = useContent();
  const { favorites, toggleFavorite, storageError } = useFavorites();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!data) return;
    const page = analyticsPage(data, location.pathname, location.search);
    if (page) trackPage(page);
  }, [data, location.pathname, location.search]);
  const compact = useCompact();
  const search = new URLSearchParams(location.search);
  const path = location.pathname.split("/").filter(Boolean);
  const rawScope =
    path[0] === "catalog" && path[1] === "favorites"
      ? "favorites"
      : path[0] === "topics" && path[1]
        ? `topic:${path[1]}`
        : search.get("scope") ||
          (path[0] === "catalog" &&
          isArtistRegion(normalizeRegion(path[1] || ""))
            ? `category:${normalizeRegion(path[1])}`
            : "category:western");
  const scope = rawScope === "category:foreign" ? "category:western" : rawScope;
  const feedPath =
    scope === "favorites"
      ? "/catalog/favorites"
      : scope.startsWith("topic:")
        ? `/topics/${scope.slice(6)}`
        : scope.startsWith("artist:")
          ? "/works"
          : `/catalog/${isArtistRegion(scope.slice(9)) ? scope.slice(9) : "western"}`;
  const isViewer = path[0] === "artworks" && path[2] === "view";
  const isInfo = isViewer && path[3] === "info";
  const isDetail = path[0] === "artworks" && !isViewer;
  const requestedId = canonicalArtworkId(
    isDetail || isViewer ? path[1] : undefined,
  );
  const content = useArtworkContent(data, requestedId);
  const artworkData = useMemo(
    () =>
      data && (content.data || isViewer)
        ? {
            artists: data.artists,
            venues: data.venues,
            holdings: data.holdings,
            images: content.data?.images ?? [],
            media: data.media,
          }
        : undefined,
    [data, content.data, isViewer],
  );
  const assetId = isViewer ? search.get("asset") || undefined : undefined;
  const initialImage = useMemo(() => {
    if (!isViewer || !data || !requestedId) return;
    return assetId
      ? data.images.find(
          (image) => image.artworkId === requestedId && image.id === assetId,
        )
      : primaryImage(data, requestedId);
  }, [data, requestedId, isViewer, assetId]);
  const panel = isDetail;
  const mapScene = path[0] === "map" || isDetail || path[0] === "venues";
  const topicDirectory = path[0] === "catalog" && path[1] === "topics";
  const expandedVenue = search.get("venue") || undefined;
  const catalogScene =
    path[0] === "catalog" || path[0] === "topics" || !path[0];
  const scopeDrivenScene = !catalogScene;
  const topicId = useSession((state) => state.topicId);
  const collapsed = useSession((state) => state.collapsed);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const catalogPanel = useRef<HTMLDivElement>(null);
  const closeCatalog = useCallback(() => {
    setCatalogOpen(false);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>("[data-open-catalog]")
        ?.focus({ preventScroll: true }),
    );
  }, []);
  useEffect(() => {
    if (catalogOpen)
      catalogPanel.current
        ?.querySelector<HTMLButtonElement>('button[aria-label="关闭目录"]')
        ?.focus();
  }, [catalogOpen]);
  useEffect(() => setCatalogOpen(false), [location.pathname, location.search]);
  const [focus, setFocus] = useState<{ ids: string[]; nonce: number } | null>(
    null,
  );
  const handleFocus = useCallback(
    (nonce: number) =>
      setFocus((value) => (value?.nonce === nonce ? null : value)),
    [],
  );
  const returnFocus = useRef<HTMLElement | null>(null);
  const dismissingInfo = useRef(false);
  useEffect(() => {
    dismissingInfo.current = false;
  }, [location.key]);
  const works = useMemo(
    () => (data ? scopeWorks(data, scope, favorites) : []),
    [data, scope, favorites],
  );
  const favoriteWorks = useMemo(
    () => (data ? scopeWorks(data, "favorites", favorites) : []),
    [data, favorites],
  );
  const summary = data?.artworks.find((w) => w.id === requestedId);
  const work = content.data?.work;
  const searchOpen = useAiSearch((state) => state.open);
  const guide = useMiniAppGuide({
    page: isViewer
      ? "viewer"
      : isDetail
        ? "detail"
        : ["catalog", "topics", "works", "map"].includes(path[0])
          ? path[0]
          : "other",
    routeKey: location.key,
    workId: content.data?.images.length ? work?.id : undefined,
    compact,
    blocked: catalogOpen || (!compact && searchOpen),
    coverAvailable: () =>
      !!data?.images.some((image) => image.id === miniApp.cover.id),
  });
  const selected = canonicalArtworkId(
    isDetail || isViewer ? path[1] : search.get("artwork") || undefined,
  );
  useEffect(() => {
    const parts = location.pathname.split("/");
    const query = new URLSearchParams(location.search);
    let changed = false;
    if (parts[1] === "artworks" && parts[2] === "rembrandt-rrp-58") {
      parts[2] = "rembrandt-gold-chain";
      if (query.get("asset") === "rembrandt-rrp-58-whole")
        query.set("asset", "rembrandt-gold-chain-whole");
      changed = true;
    }
    if (query.get("artwork") === "rembrandt-rrp-58") {
      query.set("artwork", "rembrandt-gold-chain");
      changed = true;
    }
    if (changed)
      navigate(`${parts.join("/")}?${query}`, {
        replace: true,
        state: location.state,
      });
  }, [location.pathname, location.search, location.state, navigate]);
  const title = data
    ? topicDirectory
      ? "精选专题"
      : scopeLabel(data, scope)
    : "看会儿画";
  const go = useCallback(
    (pathname: string, extra: Record<string, string> = {}, replace = false) => {
      returnFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const query = new URLSearchParams({ scope, ...extra });
      navigate(`${pathname}?${query}`, {
        replace,
        state: replace
          ? location.state
          : {
              depth: (location.state?.depth || 0) + 1,
              from: `${location.pathname}${location.search}`,
            },
      });
    },
    [scope, navigate, location],
  );
  const back = useCallback(() => {
    if (location.state?.depth > 0) navigate(-1);
    else if (isInfo)
      go(
        `/artworks/${path[1]}/view`,
        {
          ...(expandedVenue ? { venue: expandedVenue } : {}),
          ...(search.get("asset") ? { asset: search.get("asset")! } : {}),
        },
        true,
      );
    else if (isViewer && scope.startsWith("topic:"))
      go(`/topics/${scope.slice("topic:".length)}`, {}, true);
    else if (isViewer) go(feedPath, {}, true);
    else if (panel) go("/map", {}, true);
    else go(`/catalog/${useSession.getState().tab}`, {}, true);
    requestAnimationFrame(() => {
      const target = isInfo
        ? document.querySelector<HTMLButtonElement>("[data-viewer-info]")
        : returnFocus.current?.isConnected
          ? returnFocus.current
          : [
              ...document.querySelectorAll<HTMLButtonElement>(
                "[data-artwork-id]",
              ),
            ].find((button) => button.dataset.artworkId === requestedId);
      if (target?.isConnected) target.focus({ preventScroll: true });
    });
  }, [
    location.state,
    navigate,
    isInfo,
    isViewer,
    panel,
    go,
    path,
    search,
    feedPath,
    requestedId,
  ]);
  const dismissInformation = () => {
    if ((!isInfo && !isDetail) || dismissingInfo.current) return;
    dismissingInfo.current = true;
    const parentPath = location.state?.from?.split("?")[0] as
      string | undefined;
    const viewerPath = `/artworks/${path[1]}/view`;
    const mapParent =
      parentPath === "/map" ||
      (!compact &&
        (parentPath?.startsWith("/catalog/") ||
          parentPath?.startsWith("/topics/")));
    if ((isInfo && parentPath === viewerPath) || (isDetail && mapParent)) {
      // Pop the information entry so closing it adds no extra Back step.
      navigate(-1);
    } else {
      go(
        isInfo ? viewerPath : "/map",
        {
          ...(expandedVenue ? { venue: expandedVenue } : {}),
          ...(isInfo && search.get("asset")
            ? { asset: search.get("asset")! }
            : {}),
        },
        true,
      );
    }
  };
  useEffect(() => {
    if (!path[0])
      navigate("/catalog/western?scope=category:western", { replace: true });
    if (
      path[0] === "catalog" &&
      (isArtistRegion(normalizeRegion(path[1] || "")) ||
        ["topics", "favorites"].includes(path[1]))
    ) {
      useSession.getState().setTab(normalizeRegion(path[1]) as Category);
      if (path[1] === "topics") useSession.getState().setTopic(null);
    }
    if (path[0] === "topics") {
      useSession.getState().setTab("topics");
      useSession.getState().setTopic(path[1]);
    }
  }, [location.pathname, navigate]);
  useEffect(() => {
    // Existing museum links now open their collection directly on the map.
    if (path[0] === "venues" && path[1]) go("/map", { venue: path[1] }, true);
  }, [location.pathname, go]);
  useEffect(() => {
    if (!data || !scopeDrivenScene) return;
    if (scope === "favorites") {
      useSession.setState({ tab: "favorites", topicId: null });
      return;
    }
    const [kind, id] = scope.split(":");
    if (kind === "artist") {
      const artist = data.artists.find((item) => item.id === id);
      if (!artist) return;
      useSession.setState((state) => ({
        tab: artistRegion(artist),
        topicId: null,
        expanded: {
          ...state.expanded,
          [artistRegion(artist)]: [
            ...new Set([
              ...(state.expanded[artistRegion(artist)] ?? []),
              artist.periodId,
            ]),
          ],
        },
      }));
    } else if (kind === "topic" && data.topics.some((item) => item.id === id)) {
      useSession.setState({ tab: "topics", topicId: id });
    } else if (kind === "category" && isArtistRegion(id)) {
      useSession.setState({ tab: id, topicId: null });
    }
  }, [data, scope, scopeDrivenScene]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && catalogOpen) {
        event.preventDefault();
        closeCatalog();
      } else if (event.key === "Escape" && (panel || isViewer)) {
        event.preventDefault();
        back();
      }
    };
    addEventListener("keydown", handler);
    return () => removeEventListener("keydown", handler);
  }, [panel, isViewer, back, catalogOpen, closeCatalog]);
  useEffect(() => {
    document.title =
      summary && (isDetail || isViewer)
        ? `${summary.title} · 看会儿画`
        : `${title} · 看会儿画`;
  }, [summary, isDetail, isViewer, title]);
  if (!data)
    return (
      <main className={s.app}>
        <div className={s.loading}>
          <img src={assetUrl("brand/logo.png")} alt="" />
          <h1>看会儿画</h1>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button onClick={retry}>重新加载</button>
            </>
          ) : (
            <p role="status">正在整理画作与收藏地…</p>
          )}
        </div>
      </main>
    );
  const openWork = (id: string) =>
    go(
      `/artworks/${id}${compact ? "/view" : ""}`,
      expandedVenue ? { venue: expandedVenue } : {},
      isDetail && !compact,
    );
  const locate = (ids: string[]) => setFocus({ ids, nonce: Date.now() });
  const selectWork = (item: ArtworkSummary) => go(`/artworks/${item.id}/view`);
  const showMap = () => {
    go("/map");
    locate([]);
  };
  const renderCatalog = () => (
    <Catalog
      data={data}
      scope={scope}
      compact={compact}
      navigationOnly
      onMiniApp={
        panel
          ? undefined
          : () => {
              if (compact) closeCatalog();
              guide.open();
            }
      }
      onClose={compact ? closeCatalog : undefined}
      topicId={topicId}
      selected={selected}
      favoriteWorks={favoriteWorks}
      storageError={storageError}
      searchRevision={data.detailBase?.split("/")[1]}
      onSearchWork={(work) =>
        go(`/artworks/${work.id}/view`, {
          scope: `artist:${work.artistIds[0]}`,
        })
      }
      onTab={(tab) => {
        closeCatalog();
        useSession.getState().setTab(tab);
        go(
          `/catalog/${tab}`,
          tab === "topics"
            ? { scope: "category:china" }
            : { scope: tab === "favorites" ? "favorites" : `category:${tab}` },
          true,
        );
      }}
      onArtist={(id) => {
        closeCatalog();
        go("/works", { scope: `artist:${id}` });
      }}
      onTopic={(id) => {
        closeCatalog();
        useSession.getState().setTopic(id);
        go(`/topics/${id}`, { scope: `topic:${id}` });
      }}
      onBack={() => {
        useSession.getState().setTopic(null);
        if (location.state?.depth > 0) navigate(-1);
        else go("/catalog/topics", {}, true);
      }}
      onMap={showMap}
      onWork={selectWork}
    />
  );
  const showCatalog = () => {
    const directoryPath = feedPath;
    // This control means "directory", not "previous map operation". Reuse
    // the actual directory entry when available, including its scroll state.
    if (
      location.state?.depth > 0 &&
      location.state?.from?.split("?")[0] === directoryPath
    ) {
      navigate(-1);
    } else {
      // Shared links and older map histories may have no directory parent.
      // Clear their ancestry so later controls cannot replay stale map steps.
      navigate(`${directoryPath}?${new URLSearchParams({ scope })}`, {
        replace: true,
        state: null,
      });
    }
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(
          '[aria-label="名画目录"] button[aria-current="true"]',
        )
        ?.focus({ preventScroll: true });
    });
  };
  const loadingInformation = (
    <div className={s.contentStatus}>
      <h1>{summary?.title}</h1>
      {content.error ? (
        <>
          <p role="alert">{content.error}</p>
          <button onClick={content.retry}>重新加载作品</button>
          <button onClick={() => window.location.reload()}>刷新页面</button>
        </>
      ) : (
        <p role="status">正在加载作品资料…</p>
      )}
    </div>
  );
  const information =
    work && artworkData ? (
      <ArtworkDetails
        data={artworkData}
        work={work}
        assetId={assetId}
        showPreview={!isViewer}
        favorite={favorites.has(work.id)}
        onToggleFavorite={() => toggleFavorite(work.id)}
        storageError={storageError}
        onView={
          isDetail
            ? () =>
                go(
                  `/artworks/${work.id}/view`,
                  expandedVenue ? { venue: expandedVenue } : {},
                )
            : undefined
        }
        onVenue={(id) => {
          go("/map", { venue: id, artwork: work.id });
        }}
      />
    ) : summary ? (
      loadingInformation
    ) : (
      <EmptyState title="暂未找到这幅作品">
        <button onClick={showCatalog}>返回目录</button>
      </EmptyState>
    );
  const directoryTopicIds = (
    data.directoryTopicIds ?? localDirectory.topicIds
  ).filter((id) => data.topics.some((topic) => topic.id === id));
  return (
    <main
      className={`${s.app} ${compact ? s.compact : s.desktop} ${collapsed && !compact ? s.collapsed : ""}`}
    >
      {!isViewer && (
        <>
          {compact && catalogOpen && (
            <div
              className={s.catalogShade}
              onClick={closeCatalog}
              aria-hidden="true"
            />
          )}
          {(!compact || catalogOpen) && (
            <div
              ref={catalogPanel}
              id="atlas-catalog"
              className={`${s.sidebar} ${compact ? s.catalogDrawer : ""}`}
              role={compact ? "dialog" : undefined}
              aria-label={compact ? "浏览目录" : undefined}
              aria-modal={compact ? true : undefined}
              inert={!compact && collapsed}
              aria-hidden={!compact && collapsed}
              onKeyDown={(event) => {
                if (!compact || event.key !== "Tab") return;
                const controls =
                  catalogPanel.current?.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), a[href], input, textarea, [tabindex="0"]',
                  );
                if (!controls?.length) return;
                const first = controls[0],
                  last = controls[controls.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first.focus();
                }
              }}
            >
              {renderCatalog()}
            </div>
          )}
          <section className={s.workspace} inert={compact && catalogOpen}>
            {mapScene ? (
              <section className={s.mapArea} aria-label="探索收藏地">
                <Suspense
                  fallback={
                    <div className={s.mapPlaceholder}>正在展开地图…</div>
                  }
                >
                  <AtlasMap
                    key={scope}
                    data={data}
                    works={works}
                    scope={scope}
                    historyKey={location.key}
                    selected={selected}
                    expandedVenue={expandedVenue}
                    compact={compact}
                    panel={panel}
                    focus={focus}
                    onFocusHandled={handleFocus}
                    onWork={openWork}
                    onVenue={(id) =>
                      go("/map", { venue: id }, path[0] === "map")
                    }
                    onVenueCollapse={() => {
                      const query = new URLSearchParams(location.search);
                      query.delete("venue");
                      navigate(`${location.pathname}?${query}`, {
                        replace: true,
                        state: location.state,
                      });
                    }}
                    onOverview={() => {
                      go("/map", {}, true);
                      locate([]);
                    }}
                    onList={() => go("/works")}
                    onCanvasInteraction={
                      isDetail ? dismissInformation : undefined
                    }
                  />
                </Suspense>
                {!panel && (
                  <header className={s.mapHeader}>
                    <IconButton
                      icon="back"
                      label="返回画作列表"
                      onClick={showCatalog}
                    />
                    <h1>{title}</h1>
                    <span />
                  </header>
                )}
                {isDetail && (
                  <ArtworkInfoPanel
                    onClose={back}
                    closeLabel={compact ? "返回上一页" : "关闭详情"}
                  >
                    {information}
                  </ArtworkInfoPanel>
                )}
              </section>
            ) : (
              <section className={s.feedArea} aria-label="浏览画作">
                <BrowseHeader
                  title={topicDirectory ? "精选专题" : title}
                  caption={
                    topicDirectory
                      ? `${directoryTopicIds.length} 个专题`
                      : `${works.length} 幅作品${scope === "favorites" ? " · 最近收藏在前" : ""}`
                  }
                  onCatalog={compact ? () => setCatalogOpen(true) : undefined}
                  onSearch={
                    compact
                      ? () => {
                          useAiSearch.setState({ open: true });
                          setCatalogOpen(true);
                        }
                      : undefined
                  }
                  onMap={topicDirectory ? undefined : showMap}
                  onTopics={
                    scope.startsWith("topic:") && !topicDirectory
                      ? () => go("/catalog/topics", { scope: "category:china" })
                      : undefined
                  }
                />
                {topicDirectory ? (
                  <TopicFeed
                    data={data}
                    topicIds={directoryTopicIds}
                    onSelect={(id) =>
                      go(`/topics/${id}`, { scope: `topic:${id}` })
                    }
                  />
                ) : (
                  <ArtworkFeed
                    key={scope}
                    data={data}
                    works={works}
                    scope={scope}
                    onSelect={selectWork}
                  />
                )}
              </section>
            )}
            {!compact && (
              <button
                className={s.fold}
                aria-label={collapsed ? "展开目录" : "收起目录"}
                aria-expanded={!collapsed}
                aria-controls="atlas-catalog"
                onClick={() => useSession.getState().setCollapsed(!collapsed)}
              >
                <Icon name="chevron" size={18} />
              </button>
            )}
          </section>
        </>
      )}
      {isViewer && summary && artworkData && (
        <Suspense
          fallback={
            <ViewerStart
              image={initialImage}
              title={summary.title}
              onBack={back}
            />
          }
        >
          <ArtworkViewer
            data={artworkData}
            work={work ?? summary}
            initialImage={initialImage}
            contentFailure={
              content.error
                ? { message: content.error, retry: content.retry }
                : undefined
            }
            assetId={assetId}
            compact={compact}
            infoOpen={isInfo}
            favorite={favorites.has(summary.id)}
            onToggleFavorite={() => toggleFavorite(summary.id)}
            storageError={storageError}
            onBack={back}
            onZoomIn={guide.onZoomIn}
            onInfo={() =>
              isInfo
                ? back()
                : go(`/artworks/${summary.id}/view/info`, {
                    ...(expandedVenue ? { venue: expandedVenue } : {}),
                    ...(search.get("asset")
                      ? { asset: search.get("asset")! }
                      : {}),
                  })
            }
            onCanvasInteraction={isInfo ? dismissInformation : undefined}
            onAsset={(id) =>
              go(
                `/artworks/${summary.id}/view`,
                {
                  ...(expandedVenue ? { venue: expandedVenue } : {}),
                  asset: id,
                },
                true,
              )
            }
          />
        </Suspense>
      )}
      {isViewer && !summary && (
        <EmptyState title="暂未找到这幅作品">
          <button onClick={showCatalog}>返回目录</button>
        </EmptyState>
      )}
      {isInfo && (
        <ArtworkInfoPanel onClose={back}>{information}</ArtworkInfoPanel>
      )}
      {guide.dialog}
    </main>
  );
}
