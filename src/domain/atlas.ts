import {
  artistRegion,
  normalizeRegion,
  regionLabel,
  type ArtistRegion,
} from "./artistRegions.ts";
import { z } from "zod";
import type { MediaSession } from "../infrastructure/mediaSession";

const rights = z.object({
  version: z.number(),
  display: z.boolean(),
  download: z.boolean(),
  reason: z.string().optional(),
});

const resource = z.object({
  url: z.string(),
  width: z.number(),
  height: z.number(),
  bytes: z.number(),
});
const browseResource = resource
  .omit({ bytes: true })
  .partial({ width: true, height: true });
const delivery = z.discriminatedUnion("kind", [
  resource.extend({ kind: z.literal("image"), format: z.string() }),
  z.object({
    kind: z.literal("dzi"),
    url: z.string(),
    width: z.number(),
    height: z.number(),
    tileSize: z.number(),
    overlap: z.number(),
    tileCount: z.number(),
    totalBytes: z.number(),
    maxTileBytes: z.number(),
  }),
]);
export const imageSchema = z.object({
  id: z.string(),
  artworkId: z.string(),
  role: z.enum(["whole", "detail", "reference"]),
  label: z.string(),
  order: z.number(),
  width: z.number(),
  height: z.number(),
  thumbnail: resource,
  preview: resource,
  delivery,
  sourceUrl: z.string(),
  sourceImageUrl: z.string(),
  sourceHash: z.string(),
  credit: z.string(),
  licenseLabel: z.string().optional(),
  licenseUrl: z.string().optional(),
  usageTerms: z.string().optional(),
  quality: z.enum(["high", "standard"]).default("standard"),
  rights: rights.optional(),
  access: z
    .object({
      display: z.boolean(),
      download: z.boolean(),
      state: z.enum(["normal", "view_only", "hidden"]),
    })
    .optional(),
  displayPermission: z.unknown().optional(),
  publicationStatus: z
    .enum(["cleared", "review-required"])
    .default("review-required"),
});
export const atlasSchema = z.object({
  version: z.number(),
  updatedAt: z.string(),
  periods: z.array(
    z.object({
      id: z.string(),
      category: z.enum(["china", "foreign"]),
      name: z.string(),
      dateLabel: z.string(),
    }),
  ),
  artists: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.enum(["china", "foreign"]),
      directoryRegion: z
        .enum(["china", "western", "japan", "russia"])
        .optional(),
      periodId: z.string(),
      lifeLabel: z.string(),
      countryLabel: z.string(),
      // Attribution is required even when an artist has no directory entry.
      directoryVisible: z.boolean().optional(),
    }),
  ),
  artworks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      artistIds: z.array(z.string()),
      dateLabel: z.string().default(""),
      medium: z.string().default(""),
      catalogNumber: z.string().optional(),
      inventoryNumber: z.string().optional(),
      description: z.string().default(""),
      sourceUrl: z.string().default(""),
      note: z.string().default(""),
      guide: z
        .object({
          background: z.string().optional(),
          story: z.string().optional(),
          looking: z.array(z.string()).optional(),
          scope: z.enum(["individual", "contextual"]),
          scopeNote: z.string().optional(),
          sources: z
            .array(z.object({ label: z.string(), url: z.string().url() }))
            .min(1),
        })
        .optional(),
      imageStatus: z.literal("unavailable").optional(),
      imageRightsNotice: z.string().optional(),
    }),
  ),
  venues: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      country: z.string(),
      branch: z.string().optional(),
      coordinates: z.tuple([z.number(), z.number()]).nullable(),
      sourceUrl: z.string(),
      coordinateNote: z.string().optional(),
    }),
  ),
  holdings: z.array(
    z.object({
      artworkId: z.string(),
      venueId: z.string(),
      note: z.string(),
      verifiedAt: z.string(),
      sourceUrl: z.string(),
    }),
  ),
  topics: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      artworkIds: z.array(z.string()),
    }),
  ),
  images: z.array(imageSchema),
});
export type Atlas = z.infer<typeof atlasSchema>;
export type Artwork = Atlas["artworks"][number];
export type Venue = Atlas["venues"][number];
export type ImageAsset = z.infer<typeof imageSchema>;
// Browsing needs only identifiers, captions, thumbnails and map relations.
// Reading and viewing a work loads its complete metadata separately.
export const browseAtlasSchema = atlasSchema.extend({
  directoryTopicIds: z.array(z.string()).optional(),
  artworks: z.array(
    atlasSchema.shape.artworks.element
      .pick({
        id: true,
        title: true,
        artistIds: true,
        imageStatus: true,
      })
      .extend({ id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/) }),
  ),
  images: z.array(
    imageSchema.pick({ id: true, artworkId: true, role: true }).extend({
      width: z.number().optional(),
      height: z.number().optional(),
      thumbnail: browseResource,
      preview: browseResource.optional(),
      publicationStatus: z.enum(["cleared", "review-required"]).optional(),
      rights: rights.optional(),
    }),
  ),
  venues: z.array(
    atlasSchema.shape.venues.element.pick({
      id: true,
      name: true,
      city: true,
      country: true,
      coordinates: true,
    }),
  ),
  holdings: z.array(
    atlasSchema.shape.holdings.element.pick({ artworkId: true, venueId: true }),
  ),
});
export const catalogIndexSchema = browseAtlasSchema.extend({
  detailBase: z.string().regex(/^artwork-details\/[a-f0-9]{20}\/$/),
});
export const artworkContentSchema = z.object({
  work: atlasSchema.shape.artworks.element,
  images: z.array(imageSchema),
});
export type BrowseAtlas = z.infer<typeof browseAtlasSchema>;
export type CatalogIndex = z.infer<typeof catalogIndexSchema> & {
  /** Runtime-only base of the pinned content release, never read from JSON. */
  contentBase?: string;
  media?: MediaSession;
};
export type ArtworkSummary = BrowseAtlas["artworks"][number];
export type ImageSummary = BrowseAtlas["images"][number];
export type VenueSummary = BrowseAtlas["venues"][number];
export type ArtworkContent = z.infer<typeof artworkContentSchema>;
export type ArtworkContext = Pick<
  BrowseAtlas,
  "artists" | "venues" | "holdings"
> & {
  images: ImageAsset[];
  media?: MediaSession;
};
export type Category = ArtistRegion | "topics" | "favorites";
export type Scope =
  | `artist:${string}`
  | `topic:${string}`
  | `category:${ArtistRegion}`
  | "category:foreign"
  | "favorites";

// Project the web catalog only after supplemental images and the current
// media policy have been applied. A detail tile alone cannot open a viewer.
export function browsableCatalog(index: CatalogIndex): CatalogIndex {
  const visible = new Set<string>();
  for (const image of index.images) {
    if (
      (image.role === "whole" || image.role === "reference") &&
      image.thumbnail.url.trim()
    )
      visible.add(image.artworkId);
  }
  return {
    ...index,
    artworks: index.artworks.filter((work) => visible.has(work.id)),
    holdings: index.holdings.filter((item) => visible.has(item.artworkId)),
    images: index.images.filter((image) => visible.has(image.artworkId)),
    topics: index.topics
      .map((topic) => ({
        ...topic,
        artworkIds: topic.artworkIds.filter((id) => visible.has(id)),
      }))
      .filter((topic) => topic.artworkIds.length > 0),
  };
}

export function scopeWorks<T extends ArtworkSummary>(
  data: Omit<BrowseAtlas, "artworks"> & { artworks: T[] },
  scope: string,
  favorites: ReadonlySet<string> = new Set(),
): T[] {
  if (scope === "favorites") {
    const byId = new Map(data.artworks.map((work) => [work.id, work]));
    // Never remove IDs from storage when a record drops out of the catalog.
    return [...favorites]
      .reverse()
      .flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }
  const visible = data.artworks;
  const [kind, id] = scope.split(":");
  if (kind === "topic") {
    const byId = new Map(visible.map((work) => [work.id, work]));
    return [
      ...new Set(
        data.topics.find((topic) => topic.id === id)?.artworkIds ?? [],
      ),
    ].flatMap((key) => (byId.get(key) ? [byId.get(key)!] : []));
  }
  const ids = new Set(
    data.artists
      .filter((artist) =>
        kind === "artist"
          ? artist.id === id
          : artistRegion(artist) === normalizeRegion(id),
      )
      .map((artist) => artist.id),
  );
  return visible.filter((work) => work.artistIds.some((id) => ids.has(id)));
}
export function scopeLabel(data: BrowseAtlas, scope: string) {
  if (scope === "favorites") return "我的收藏";
  const [kind, id] = scope.split(":");
  return kind === "artist"
    ? (data.artists.find((a) => a.id === id)?.name ?? "画家")
    : kind === "topic"
      ? (data.topics.find((t) => t.id === id)?.title ?? "专题")
      : `${regionLabel(id)}名画`;
}
export function venueWorks<T extends ArtworkSummary>(
  data: Pick<BrowseAtlas, "holdings">,
  works: T[],
  venueIds: string[],
) {
  const ids = new Set(
    data.holdings
      .filter((holding) => venueIds.includes(holding.venueId))
      .map((holding) => holding.artworkId),
  );
  return works.filter((work) => ids.has(work.id));
}
export function workVenues<T extends VenueSummary>(
  data: Pick<BrowseAtlas, "holdings"> & { venues: T[] },
  workId: string,
) {
  const ids = new Set(
    data.holdings.filter((h) => h.artworkId === workId).map((h) => h.venueId),
  );
  return data.venues.filter((v) => ids.has(v.id));
}
export function scopeVenues<T extends VenueSummary>(
  data: Pick<BrowseAtlas, "holdings"> & { venues: T[] },
  works: ArtworkSummary[],
) {
  const workIds = new Set(works.map((w) => w.id));
  const ids = new Set(
    data.holdings.filter((h) => workIds.has(h.artworkId)).map((h) => h.venueId),
  );
  return data.venues.filter((v) => ids.has(v.id) && v.coordinates);
}
export const primaryImage = <T extends ImageSummary>(
  data: { images: T[] },
  id: string,
) =>
  data.images.find(
    (image) =>
      image.artworkId === id &&
      (image.role === "whole" || image.role === "reference"),
  );
export function artistWorkCounts(data: BrowseAtlas): Map<string, number> {
  const counts = new Map(data.artists.map((artist) => [artist.id, 0]));
  for (const work of data.artworks) {
    for (const artistId of new Set(work.artistIds))
      counts.set(artistId, (counts.get(artistId) ?? 0) + 1);
  }
  return counts;
}
export const artistLabel = (
  data: Pick<Atlas, "artists">,
  work: Pick<Artwork, "artistIds">,
) =>
  work.artistIds
    .map(
      (id) =>
        data.artists.find((artist) => artist.id === id)?.name ?? "作者待核实",
    )
    .join("、");
export function assetUrl(url: string) {
  // JSON media paths are relative to public/, never to the catalog URL or route.
  // Historical catalogs contain absolute URLs for our original OSS endpoint.
  // Migrate only that exact prefix; preserve third-party provenance URLs.
  const legacy =
    "https://halfbvg-art-assets.oss-cn-shanghai.aliyuncs.com/where-is-art/";
  if (url.startsWith(legacy))
    return `https://assets.halfbvg.com/where-is-art/${url.slice(legacy.length)}`;
  // Keep other external URLs (including data/blob and protocol-relative URLs) intact.
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return url;
  const base =
    import.meta.env.VITE_ASSET_BASE_URL?.trim() || import.meta.env.BASE_URL;
  return `${base.replace(/\/+$/, "")}/${url.replace(/^(?:\.\/|\/)+/, "")}`;
}
export function validateBrowseRelations(
  data: BrowseAtlas,
  allowAlternateImages = false,
): string[] {
  const errors: string[] = [];
  for (const key of [
    "artists",
    "artworks",
    "venues",
    "topics",
    "images",
    "periods",
  ] as const) {
    const ids = data[key].map((item) => item.id);
    if (new Set(ids).size !== ids.length) errors.push(`${key} 的 ID 重复`);
  }
  const workIds = new Set(data.artworks.map((w) => w.id));
  const venues = new Set(data.venues.map((v) => v.id));
  const artistIds = new Set(data.artists.map((a) => a.id));
  const periodIds = new Set(data.periods.map((p) => p.id));
  const imagesByWork = new Map<string, ImageSummary[]>();
  for (const image of data.images) {
    const images = imagesByWork.get(image.artworkId) ?? [];
    images.push(image);
    imagesByWork.set(image.artworkId, images);
  }
  for (const artist of data.artists)
    if (!periodIds.has(artist.periodId))
      errors.push(`画家 ${artist.id} 的时期不存在`);
  for (const work of data.artworks) {
    if (
      !work.artistIds.length ||
      work.artistIds.some((id) => !artistIds.has(id))
    )
      errors.push(`作品 ${work.id} 的画家不存在`);
    const images = imagesByWork.get(work.id) ?? [];
    if (work.imageStatus === "unavailable") {
      if (images.length) errors.push(`作品 ${work.id} 标记无图但存在图像`);
    } else {
      const primaryCount = images.filter(
        (image) => image.role === "whole" || image.role === "reference",
      ).length;
      if (allowAlternateImages ? primaryCount < 1 : primaryCount !== 1)
        errors.push(`作品 ${work.id} 必须有且仅有一张全图或参考主图`);
    }
  }
  for (const venue of data.venues)
    if (
      venue.coordinates &&
      (Math.abs(venue.coordinates[0]) > 180 ||
        Math.abs(venue.coordinates[1]) > 90)
    )
      errors.push(`收藏地 ${venue.id} 坐标无效`);
  for (const holding of data.holdings)
    if (!workIds.has(holding.artworkId) || !venues.has(holding.venueId))
      errors.push("收藏关系引用不存在");
  for (const image of data.images) {
    if (!workIds.has(image.artworkId))
      errors.push(`图像 ${image.id} 无对应作品`);
  }
  for (const topic of data.topics)
    if (
      !topic.artworkIds.length ||
      new Set(topic.artworkIds).size !== topic.artworkIds.length ||
      topic.artworkIds.some((id) => !workIds.has(id))
    )
      errors.push(`专题 ${topic.id} 无效`);
  return errors;
}

export function validateRelations(
  data: Atlas,
  allowAlternateImages = false,
): string[] {
  const errors = validateBrowseRelations(data, allowAlternateImages);
  // The 20 MB limit belongs to local media preparation/check scripts.
  // Independent releases may preserve larger originals; their file size
  // must not invalidate readable metadata or the preview-first viewer.
  for (const image of data.images) {
    if (
      image.width <= 0 ||
      image.height <= 0 ||
      image.delivery.width !== image.width ||
      image.delivery.height !== image.height
    )
      errors.push(`${image.id} 图像尺寸无效`);
  }
  return errors;
}
