// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import fs from "node:fs";
import { version } from "../package.json";
const catalog = JSON.parse(
  fs.readFileSync("public/catalog-index.json", "utf8"),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("loads only the lightweight release index while images can live on OSS", async () => {
  vi.stubEnv("BASE_URL", "/where-is-art/");
  vi.stubEnv("VITE_CONTENT_BASE_URL", "");
  vi.stubEnv("VITE_ASSET_BASE_URL", "https://assets.example/where-is-art/");
  const fetch = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => catalog });
  vi.stubGlobal("fetch", fetch);
  const { useContent } = await import("../src/infrastructure/useContent");
  const view = renderHook(() => useContent());
  await waitFor(() => expect(view.result.current.data).toBeDefined());
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    `/where-is-art/catalog-index.json?v=${version}`,
    expect.objectContaining({ cache: "no-cache" }),
  );
  expect(view.result.current.data?.artworks[0]).not.toHaveProperty("guide");
  expect(view.result.current.data?.images[0]).not.toHaveProperty("delivery");
});

it("excludes records without a primary image from browsing without deleting saved IDs", async () => {
  const {
    browsableCatalog,
    artistWorkCounts,
    scopeWorks,
    scopeVenues,
    catalogIndexSchema,
  } = await import("../src/domain/atlas");
  const data = catalogIndexSchema.parse(catalog);
  const missing = "wang-wei-bm-style";
  const reference = "wang-wei-freer-F1919.124";
  const ids = new Set([missing, reference]);
  const noImageVenue = data.holdings.find(
    (h) => h.artworkId === missing,
  )!.venueId;
  const source = {
    ...data,
    artworks: data.artworks.filter((w) => ids.has(w.id)),
    images: data.images.filter((i) => ids.has(i.artworkId)),
    holdings: data.holdings.filter((h) => ids.has(h.artworkId)),
    topics: [
      { ...data.topics[0], id: "mixed", artworkIds: [missing, reference] },
      { ...data.topics[0], id: "empty", artworkIds: [missing] },
    ],
  };
  const visible = browsableCatalog(source);
  for (const scope of [
    "artist:wang-wei",
    "category:china",
    "topic:mixed",
    "favorites",
  ]) {
    expect(scopeWorks(visible, scope, ids).map((w) => w.id)).toEqual([
      reference,
    ]);
  }
  expect(artistWorkCounts(visible).get("wang-wei")).toBe(1);
  expect(visible.topics.map((t) => t.artworkIds)).toEqual([[reference]]);
  expect(scopeVenues(visible, visible.artworks).map((v) => v.id)).not.toContain(
    noImageVenue,
  );
  expect(visible.holdings.every((h) => h.artworkId === reference)).toBe(true);
  expect(ids.has(missing)).toBe(true);
  expect(source.artworks).toHaveLength(2);
  expect(source.topics[0].artworkIds).toEqual([missing, reference]);
});
