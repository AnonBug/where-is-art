import { z } from "zod";
import {
  imageSchema,
  type ArtworkContent,
  type CatalogIndex,
  type ImageAsset,
} from "../domain/atlas";
import { mayDownload } from "../domain/imageRights";
import type { MediaPolicyManager } from "./mediaPolicy";

export const mediaArchiveSchema = z
  .object({ schemaVersion: z.literal(1), images: z.array(imageSchema) })
  .refine(
    (value) =>
      new Set(value.images.map((i) => i.id)).size === value.images.length,
  );
const NOTICE =
  "部分作品或图像的版权及再利用许可尚未明确，本页仅提供在线欣赏，不提供下载。展示不代表获得授权；如有权利问题，请联系 anonbug1984@gmail.com 核查、下架。";

export function createMediaSession(
  index: CatalogIndex,
  extra: ImageAsset[],
  policy: MediaPolicyManager,
) {
  const works = new Map(index.artworks.map((w) => [w.id, w]));
  const archive = extra.filter((i) => works.has(i.artworkId));
  const present = new Map(index.images.map((i) => [i.id, i]));
  for (const image of archive) {
    const main = present.get(image.id);
    if (main && main.artworkId !== image.artworkId)
      throw Error("图片补充目录关联不正确");
  }
  const images = [
    ...index.images,
    ...archive.filter((i) => !present.has(i.id)),
  ];
  const available = new Set(images.map((i) => i.artworkId));
  const raw: CatalogIndex = {
    ...index,
    images,
    artworks: index.artworks.map((w) =>
      available.has(w.id) ? { ...w, imageStatus: undefined } : w,
    ),
  };
  const artistById = new Map(index.artists.map((a) => [a.id, a]));
  const state = (image: { id: string; artworkId: string }) =>
    policy.state(image, works.get(image.artworkId)?.artistIds || []);
  const projectImage = (image: ImageAsset): ImageAsset => {
    const s = state(image),
      artists = (works.get(image.artworkId)?.artistIds || []).flatMap((id) =>
        artistById.has(id) ? [artistById.get(id)!] : [],
      );
    return {
      ...image,
      access: {
        state: s,
        display: s !== "hidden",
        download: s === "normal" && mayDownload(image, artists),
      },
    };
  };
  const session = {
    raw,
    policy,
    index(): CatalogIndex {
      return {
        ...raw,
        media: session,
        images: raw.images.filter((i) => state(i) !== "hidden"),
      };
    },
    merge(content: ArtworkContent): ArtworkContent {
      const seen = new Set(content.images.map((i) => i.id));
      const merged = [
        ...content.images,
        ...archive.filter(
          (i) => i.artworkId === content.work.id && !seen.has(i.id),
        ),
      ];
      const work = merged.length
        ? { ...content.work, imageStatus: undefined }
        : content.work;
      return { work, images: merged };
    },
    project(content: ArtworkContent): ArtworkContent {
      const images = content.images
        .map(projectImage)
        .filter((i) => i.access!.display);
      const restricted = content.images.some(
        (i) => i.publicationStatus === "review-required",
      );
      return {
        work: restricted
          ? { ...content.work, imageRightsNotice: NOTICE }
          : content.work,
        images,
      };
    },
    async canSave(image: ImageAsset) {
      await policy.refresh();
      return projectImage(image).access!.download;
    },
  };
  return session;
}
export type MediaSession = ReturnType<typeof createMediaSession>;
