// @vitest-environment jsdom
import fs from "node:fs";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const index = JSON.parse(fs.readFileSync("public/catalog-index.json", "utf8"));
const directory = {
  schemaVersion: 1,
  topicIds: ["danae", "rembrandt-self-portraits"],
};
const revision = index.detailBase.split("/")[1];
const base = "https://assets.example/where-is-art/content/";
const release = `${base}releases/${revision}/`;
const pointer = {
  schemaVersion: 1,
  revision,
  index: `releases/${revision}/catalog-index.json`,
};
const response = (data: unknown) => ({ ok: true, json: async () => data });
const archive = { schemaVersion: 1, images: [] };
const policy = {
  schemaVersion: 1,
  revision: "test-policy",
  updatedAt: "2026-12-04T00:00:00Z",
  entries: [],
};
beforeEach(() => {
  vi.stubEnv("BASE_URL", "/where-is-art/");
  vi.stubEnv("VITE_CONTENT_BASE_URL", base.slice(0, -1));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("loads the remote pointer and index, then only the selected detail in that pinned release", async () => {
  const detail = JSON.parse(
    fs.readFileSync(`public/${index.detailBase}mona.json`, "utf8"),
  );
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response(pointer))
    .mockResolvedValueOnce(response(directory))
    .mockResolvedValueOnce(response(index))
    .mockResolvedValueOnce(response(archive))
    .mockResolvedValueOnce(response(policy))
    .mockResolvedValueOnce(response(detail));
  vi.stubGlobal("fetch", fetcher);
  const { useContent } = await import("../src/infrastructure/useContent");
  const { useArtworkContent } =
    await import("../src/infrastructure/useArtworkContent");
  const view = renderHook(
    ({ id }) => {
      const catalog = useContent();
      return { catalog, detail: useArtworkContent(catalog.data, id) };
    },
    { initialProps: { id: undefined as string | undefined } },
  );
  await waitFor(() => expect(view.result.current.catalog.data).toBeDefined());
  expect(fetcher.mock.calls.map(([url]) => url.split("?v=")[0])).toEqual([
    `${base}current.json`,
    `${base}topic-directory.json`,
    `${release}catalog-index.json`,
    `${base}media-archive.json`,
    `${base}media-policy.json`,
  ]);
  expect(fetcher.mock.calls[0][1]).toMatchObject({ cache: "no-cache" });
  view.rerender({ id: "mona" });
  await waitFor(() =>
    expect(view.result.current.detail.data?.work.id).toBe("mona"),
  );
  expect(fetcher.mock.calls[5][0]).toBe(
    `${release}${index.detailBase}mona.json`,
  );
  const second = renderHook(() => useContent());
  await waitFor(() => expect(second.result.current.data).toBeDefined());
  expect(fetcher).toHaveBeenCalledTimes(6);
  expect(view.result.current.catalog.data?.contentBase).toBe(release);
  expect(view.result.current.catalog.data?.directoryTopicIds).toEqual(
    directory.topicIds,
  );
});

it.each([2, 3])(
  "loads a published work with %i full/reference views in both its index and detail",
  async (count) => {
    const detail = JSON.parse(
      fs.readFileSync(`public/${index.detailBase}mona.json`, "utf8"),
    );
    const multi = structuredClone(index);
    const primary = detail.images.find(
      (image: { role: string }) => image.role === "whole",
    );
    // Independently published original scans can exceed the local 20 MB
    // preparation budget. Metadata loading must still reach the viewer.
    primary.delivery.bytes = 62_292_852;
    const summary = multi.images.find(
      (image: { id: string }) => image.id === primary.id,
    );
    for (let i = 1; i < count; i++) {
      const id = `mona-reference-${i}`;
      detail.images.push({ ...primary, id, role: "reference", order: i });
      multi.images.push({ ...summary, id, role: "reference" });
    }
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(response(pointer))
        .mockResolvedValueOnce(response(directory))
        .mockResolvedValueOnce(response(multi))
        .mockResolvedValueOnce(response(archive))
        .mockResolvedValueOnce(response(policy))
        .mockResolvedValueOnce(response(detail)),
    );
    const { useContent } = await import("../src/infrastructure/useContent");
    const { useArtworkContent } =
      await import("../src/infrastructure/useArtworkContent");
    const view = renderHook(() => {
      const catalog = useContent();
      return { catalog, detail: useArtworkContent(catalog.data, "mona") };
    });
    await waitFor(() =>
      expect(view.result.current.detail.data?.work.id).toBe("mona"),
    );
    expect(view.result.current.catalog.error).toBe("");
    expect(view.result.current.detail.error).toBe("");
    expect(
      view.result.current.catalog.data?.images.filter(
        (image) => image.artworkId === "mona",
      ),
    ).toHaveLength(count);
    expect(
      view.result.current.detail.data?.images.map((image) => image.id),
    ).toEqual(detail.images.map((image: { id: string }) => image.id));
  },
);

it.each(["missing-primary", "duplicate-image", "unknown-work"])(
  "still rejects an invalid published index: %s",
  async (problem) => {
    const invalid = structuredClone(index);
    if (problem === "missing-primary")
      invalid.images = invalid.images.filter(
        (image: { artworkId: string }) => image.artworkId !== "mona",
      );
    if (problem === "duplicate-image")
      invalid.images.push({ ...invalid.images[0] });
    if (problem === "unknown-work")
      invalid.images[0].artworkId = "missing-work";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(response(pointer))
        .mockResolvedValueOnce(response(directory))
        .mockResolvedValueOnce(response(invalid)),
    );
    const { loadCatalog } =
      await import("../src/infrastructure/contentDelivery");
    await expect(loadCatalog()).rejects.toThrow("内容数据校验未通过");
  },
);

it.each([
  { ...pointer, schemaVersion: 2 },
  { ...pointer, index: "https://unrelated.example/catalog.json" },
  { ...pointer, index: `releases/${revision}/../catalog-index.json` },
])(
  "rejects unsupported or redirected release pointers before loading an index: %j",
  async (invalid) => {
    const fetcher = vi.fn().mockResolvedValue(response(invalid));
    vi.stubGlobal("fetch", fetcher);
    const { loadCatalog } =
      await import("../src/infrastructure/contentDelivery");
    await expect(loadCatalog()).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
  },
);

it("rejects an index whose details belong to another revision", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(response(pointer))
      .mockResolvedValueOnce(response(directory))
      .mockResolvedValueOnce(
        response({
          ...index,
          detailBase: "artwork-details/00000000000000000000/",
        }),
      ),
  );
  const { loadCatalog } = await import("../src/infrastructure/contentDelivery");
  await expect(loadCatalog()).rejects.toThrow("内容数据校验未通过");
});

it("does not cache a failed index, and retries the pointer to recover a newly published version", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response(pointer))
    .mockResolvedValueOnce(response(directory))
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(response(pointer))
    .mockResolvedValueOnce(response(directory))
    .mockResolvedValueOnce(response(index))
    .mockResolvedValueOnce(response(archive))
    .mockResolvedValueOnce(response(policy));
  vi.stubGlobal("fetch", fetcher);
  const { loadCatalog } = await import("../src/infrastructure/contentDelivery");
  await expect(loadCatalog()).rejects.toThrow();
  const loaded = await loadCatalog();
  expect(loaded).toMatchObject({ contentBase: release });
  loaded.media?.policy.stop();
  expect(fetcher.mock.calls.map(([url]) => url.split("?v=")[0])).toEqual([
    `${base}current.json`,
    `${base}topic-directory.json`,
    `${release}catalog-index.json`,
    `${base}current.json`,
    `${base}topic-directory.json`,
    `${release}catalog-index.json`,
    `${base}media-archive.json`,
    `${base}media-policy.json`,
  ]);
});

it("rejects a directory entry absent from the pinned catalog", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(response(pointer))
      .mockResolvedValueOnce(
        response({ schemaVersion: 1, topicIds: ["missing-topic"] }),
      )
      .mockResolvedValueOnce(response(index)),
  );
  const { loadCatalog } = await import("../src/infrastructure/contentDelivery");
  await expect(loadCatalog()).rejects.toThrow("内容数据校验未通过");
});
