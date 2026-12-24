import { z } from "zod";
import { version } from "../../package.json";
import localDirectory from "../../content/topic-directory.json";
import { rememberFeedSizes } from "./feedImages";
import { createMediaPolicy } from "./mediaPolicy";
import { createMediaSession, mediaArchiveSchema } from "./mediaSession";
import {
  catalogIndexSchema,
  validateBrowseRelations,
  type CatalogIndex,
} from "../domain/atlas";

export const contentPointerSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.string().regex(/^[a-f0-9]{20}$/),
  index: z.string(),
});
export const topicDirectorySchema = z.object({
  schemaVersion: z.literal(1),
  topicIds: z
    .array(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/))
    .refine(
      (ids) =>
        new Set(ids).size === ids.length &&
        !ids.some((id) => /-\d{8}-batch-\d+$/.test(id)),
    ),
});

async function readJson(url: string, revalidate = false) {
  const response = await fetch(url, {
    ...(revalidate ? { cache: "no-cache" as const } : {}),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("内容暂时无法加载");
  return response.json();
}

export async function loadCatalog(): Promise<CatalogIndex> {
  const configured = import.meta.env.VITE_CONTENT_BASE_URL?.trim();
  let contentBase = import.meta.env.BASE_URL;
  let indexUrl = `${contentBase}catalog-index.json?v=${version}`;
  let revision: string | undefined;
  let remoteRoot: URL | undefined;
  let directory = topicDirectorySchema.parse(localDirectory);
  if (configured) {
    const root = new URL(`${configured.replace(/\/+$/, "")}/`);
    remoteRoot = root;
    if (root.protocol !== "https:" || root.search || root.hash)
      throw new Error("内容地址配置不正确");
    const [pointerValue, directoryValue] = await Promise.all([
      readJson(new URL("current.json", root).href, true),
      readJson(new URL("topic-directory.json", root).href, true),
    ]);
    const pointer = contentPointerSchema.parse(pointerValue);
    directory = topicDirectorySchema.parse(directoryValue);
    revision = pointer.revision;
    // Restrict the pointer to this origin and its immutable release directory.
    if (pointer.index !== `releases/${revision}/catalog-index.json`)
      throw new Error("内容版本路径不正确");
    indexUrl = new URL(pointer.index, root).href;
    contentBase = new URL("./", indexUrl).href;
  }
  const data = catalogIndexSchema.parse(await readJson(indexUrl, !configured));
  if (
    // Published works can include full-scroll, restoration and panel views.
    // Require a primary image, while retaining ID and relation validation.
    validateBrowseRelations(data, true).length ||
    (revision && data.detailBase !== `artwork-details/${revision}/`) ||
    (configured &&
      directory.topicIds.some(
        (id) => !data.topics.some((topic) => topic.id === id),
      ))
  )
    throw new Error("内容数据校验未通过");
  rememberFeedSizes(data);
  const index = { ...data, contentBase, directoryTopicIds: directory.topicIds };
  if (!remoteRoot) return index;
  // These mutable documents are shared with the mini program. The immutable
  // release remains pinned; supplemental media never replace main image IDs.
  const archive = mediaArchiveSchema.parse(
    await readJson(new URL("media-archive.json", remoteRoot).href, true),
  );
  const policy = createMediaPolicy(
    new URL("media-policy.json", remoteRoot).href,
    (url) => readJson(url, true),
  );
  await policy.refresh();
  try {
    const session = createMediaSession(index, archive.images, policy);
    if (validateBrowseRelations(session.raw, true).length)
      throw new Error("图片补充目录校验未通过");
    return session.index();
  } catch (error) {
    policy.stop();
    throw error;
  }
}

export function artworkContentUrl(index: CatalogIndex, id: string) {
  return `${index.contentBase ?? import.meta.env.BASE_URL}${index.detailBase}${encodeURIComponent(id)}.json`;
}
