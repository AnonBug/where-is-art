// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor, act } from "@testing-library/react";
import {
  catalogIndexSchema,
  imageSchema,
  scopeWorks,
  artistWorkCounts,
  validateBrowseRelations,
  primaryImage,
} from "../src/domain/atlas";
import { artworkDownload } from "../src/domain/artworkDownload";
import {
  createMediaPolicy,
  MAX_POLICY_AGE,
} from "../src/infrastructure/mediaPolicy";
import {
  createMediaSession,
  mediaArchiveSchema,
} from "../src/infrastructure/mediaSession";
import { mayDownload } from "../src/domain/imageRights";
import { downloadImage } from "../src/infrastructure/downloadImage";

const revision = "a".repeat(20),
  root = "https://assets.example/content/";
const work = {
  id: "dali-work",
  title: "测试作品",
  artistIds: ["dali"],
  dateLabel: "1931",
  medium: "布面油画",
  description: "作品资料",
  sourceUrl: "https://example.org/work",
  note: "",
  imageStatus: "unavailable" as const,
};
const rawIndex = {
  version: 1,
  updatedAt: "2026-12-04",
  detailBase: `artwork-details/${revision}/`,
  periods: [
    {
      id: "surrealism",
      category: "foreign",
      name: "超现实主义",
      dateLabel: "20世纪",
    },
  ],
  artists: [
    {
      id: "dali",
      name: "达利",
      category: "foreign",
      periodId: "surrealism",
      lifeLabel: "1904—1989",
      countryLabel: "西班牙",
    },
  ],
  artworks: [work],
  venues: [],
  holdings: [],
  topics: [],
  images: [],
};
const resource = {
  url: "media/test/preview.jpg",
  width: 800,
  height: 600,
  bytes: 1000,
};
const image = imageSchema.parse({
  id: "dali-work-whole",
  artworkId: work.id,
  role: "whole",
  label: "全图",
  order: 0,
  width: 800,
  height: 600,
  thumbnail: { ...resource, url: "media/test/thumb.jpg" },
  preview: resource,
  delivery: {
    ...resource,
    kind: "image",
    format: "jpeg",
    url: "media/test/full.jpg",
  },
  sourceUrl: work.sourceUrl,
  sourceImageUrl: "https://example.org/image.jpg",
  sourceHash: "b".repeat(64),
  credit: "达利",
  licenseLabel: "作品版权待核",
  publicationStatus: "review-required",
  rights: { version: 1, display: false, download: false },
});
const doc = (state?: "view_only" | "hidden", revision = "v1") => ({
  schemaVersion: 1,
  revision,
  updatedAt: "2026-12-04T00:00:00Z",
  entries: state ? [{ scope: "artist", id: "dali", state }] : [],
});
const managers: ReturnType<typeof createMediaPolicy>[] = [];
const manager = (...args: Parameters<typeof createMediaPolicy>) => {
  const p = createMediaPolicy(...args);
  managers.push(p);
  return p;
};
afterEach(() => {
  cleanup();
  managers.splice(0).forEach((p) => p.stop());
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("merges the same supplement into lists and details, retains evidence, and never enables downloading", async () => {
  const policy = manager(root + "policy", async () => doc("view_only"));
  await policy.refresh();
  const session = createMediaSession(
    catalogIndexSchema.parse(rawIndex),
    [image],
    policy,
  );
  const index = session.index(),
    detail = session.project(session.merge({ work, images: [] }));
  expect(scopeWorks(index, "artist:dali")).toHaveLength(1);
  expect(artistWorkCounts(index).get("dali")).toBe(1);
  expect(index.images[0].thumbnail.url).toBe(image.thumbnail.url);
  expect(index.artworks[0].imageStatus).toBeUndefined();
  expect(detail.work.imageStatus).toBeUndefined();
  expect(detail.work.imageRightsNotice).toContain("展示不代表获得授权");
  expect(detail.images[0].publicationStatus).toBe("review-required");
  expect(
    artworkDownload(detail.work, detail.images[0], "达利"),
  ).toBeUndefined();
  expect(detail.images[0].access).toEqual({
    state: "view_only",
    display: true,
    download: false,
  });
});

it("main image IDs win; deleted works are not resurrected; cross-work collisions and duplicate supplemental IDs are rejected", async () => {
  const policy = manager(root + "policy", async () => doc());
  await policy.refresh();
  const main = {
    ...rawIndex,
    artworks: [{ ...work, imageStatus: undefined }],
    images: [image],
  };
  const session = createMediaSession(
    catalogIndexSchema.parse(main),
    [
      { ...image, thumbnail: { ...resource, url: "media/old.jpg" } },
      { ...image, id: "deleted", artworkId: "deleted" },
    ],
    policy,
  );
  expect(session.index().images).toHaveLength(1);
  expect(session.index().images[0].thumbnail.url).toBe(image.thumbnail.url);
  const alternate = createMediaSession(
    catalogIndexSchema.parse(main),
    [{ ...image, id: "historical-image" }],
    policy,
  );
  expect(validateBrowseRelations(alternate.raw, true)).toEqual([]);
  expect(primaryImage(alternate.index(), work.id)?.id).toBe(image.id);
  expect(
    alternate.merge({
      work: { ...work, imageStatus: undefined },
      images: [image],
    }).images,
  ).toHaveLength(2);
  expect(() =>
    mediaArchiveSchema.parse({ schemaVersion: 1, images: [image, image] }),
  ).toThrow();
  const wrong = {
    ...main,
    artworks: [
      ...main.artworks,
      { ...work, id: "other", imageStatus: "unavailable" },
    ],
  };
  expect(() =>
    createMediaSession(
      catalogIndexSchema.parse(wrong),
      [{ ...image, artworkId: "other" }],
      policy,
    ),
  ).toThrow();
});

it("applies artist/work/image restrictions with hidden winning, preserves metadata, and expires failures after ten minutes", async () => {
  let now = 10000,
    value = doc("view_only"),
    fail = false;
  const policy = manager(
    root + "policy",
    async () => {
      if (fail) throw Error("offline");
      return value;
    },
    () => now,
  );
  await policy.refresh();
  const session = createMediaSession(
    catalogIndexSchema.parse(rawIndex),
    [image],
    policy,
  );
  const cached = session.merge({ work, images: [] });
  value = {
    ...doc("view_only", "v2"),
    entries: [
      { scope: "artist", id: "dali", state: "view_only" },
      { scope: "work", id: work.id, state: "hidden" },
    ],
  };
  await policy.refresh();
  expect(session.index().images).toHaveLength(0);
  expect(session.project(cached).images).toHaveLength(0);
  expect(scopeWorks(session.index(), "artist:dali")).toHaveLength(1);
  value = doc(undefined, "v2");
  await policy.refresh();
  expect(session.index().images).toHaveLength(0);
  value = doc(undefined, "v3");
  await policy.refresh();
  expect(session.project(cached).images).toHaveLength(1);
  fail = true;
  now += MAX_POLICY_AGE + 1;
  await policy.refresh();
  expect(session.project(cached).images).toHaveLength(0);
  fail = false;
  value = {
    ...doc(undefined, "v4"),
    entries: [{ scope: "image", id: image.id, state: "view_only" }],
  };
  await policy.refresh();
  expect(session.project(cached).images[0].access?.state).toBe("view_only");
});

it("only retains downloading for documented public-domain images and checks the artist's lifetime", () => {
  const open = {
    ...image,
    publicationStatus: "cleared" as const,
    licenseLabel: "Public domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
    rights: { version: 1, display: true, download: true },
  };
  expect(mayDownload(open, [])).toBe(true);
  expect(mayDownload(open, catalogIndexSchema.parse(rawIndex).artists)).toBe(
    false,
  );
  expect(
    mayDownload({ ...open, rights: { ...open.rights, download: false } }, []),
  ).toBe(false);
  expect(
    mayDownload(
      {
        ...open,
        licenseLabel: "CC BY",
        licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      },
      [],
    ),
  ).toBe(false);
});

it("reactively clears cached lists/details and a late detail response after a remote hide, then restores them without refetching", async () => {
  vi.stubEnv("VITE_CONTENT_BASE_URL", root);
  let value = doc("view_only");
  let resolveDetail!: (value: unknown) => void;
  const detail = new Promise((resolve) => {
    resolveDetail = resolve;
  });
  const fetcher = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.endsWith("current.json"))
        return {
          schemaVersion: 1,
          revision,
          index: `releases/${revision}/catalog-index.json`,
        };
      if (url.endsWith("topic-directory.json"))
        return { schemaVersion: 1, topicIds: [] };
      if (url.endsWith("catalog-index.json")) return rawIndex;
      if (url.endsWith("media-archive.json"))
        return { schemaVersion: 1, images: [image] };
      if (url.includes("media-policy.json")) return value;
      return detail;
    },
  }));
  vi.stubGlobal("fetch", fetcher);
  const { useContent } = await import("../src/infrastructure/useContent");
  const { useArtworkContent } =
    await import("../src/infrastructure/useArtworkContent");
  const view = renderHook(() => {
    const catalog = useContent();
    return { catalog, detail: useArtworkContent(catalog.data, work.id) };
  });
  await waitFor(() =>
    expect(view.result.current.catalog.data?.images).toHaveLength(1),
  );
  const policy = view.result.current.catalog.data!.media!.policy;
  value = doc("hidden", "v2");
  await act(() => policy.refresh());
  await act(async () => resolveDetail({ work, images: [] }));
  expect(view.result.current.detail.data).toBeUndefined();
  expect(view.result.current.catalog.data?.artworks).toHaveLength(0);
  expect(view.result.current.catalog.data?.images).toHaveLength(0);
  value = doc("view_only", "v3");
  await act(() => policy.refresh());
  await waitFor(() =>
    expect(view.result.current.detail.data?.images).toHaveLength(1),
  );
  expect(view.result.current.catalog.data?.artworks[0]?.id).toBe(work.id);
  expect(
    fetcher.mock.calls.filter(([url]) => url.endsWith(work.id + ".json")),
  ).toHaveLength(1);
});

it("does not hand a downloaded Blob to the browser if the final policy check fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["image"], { type: "image/jpeg" }),
    })),
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  try {
    await expect(
      downloadImage(
        { href: "https://assets.example/image.jpg", filename: "test.jpg" },
        new AbortController().signal,
        async () => {
          throw Error("hidden");
        },
      ),
    ).rejects.toThrow("hidden");
    expect(click).not.toHaveBeenCalled();
  } finally {
    click.mockRestore();
  }
});
