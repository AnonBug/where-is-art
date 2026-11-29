import { describe, expect, it, vi } from "vitest";
import { createCatalogLoader, createHandler } from "./index.mjs";
import { validatePlan } from "./search.mjs";

const revision = "a".repeat(20);
const data = {
  detailBase: `artwork-details/${revision}/`,
  artworks: [{ id: "city", title: "城市景象", artistIds: [] }],
  images: [{ artworkId: "city", role: "whole" }],
  artists: [],
  topics: [],
  venues: [],
  holdings: [],
};
const corpus = {
  schemaVersion: 1,
  revision,
  documents: [
    {
      id: "city",
      passages: [{ field: "description", text: "城市被焚毁。", sources: [] }],
    },
  ],
};
const event = (query, mode = "ai") => ({
  rawPath: "/api/ai-search",
  requestContext: { http: { method: "POST", sourceIp: "192.0.2.1" } },
  headers: {
    "Content-Type": "application/json",
    Origin: "https://anonbug.github.io",
  },
  body: JSON.stringify({ query, revision, mode }),
});

describe("search text release availability", () => {
  it("reloads an older release instead of retaining multiple large catalog versions", async () => {
    const otherRevision = "b".repeat(20);
    const fetchJson = vi.fn(async (url) => {
      const id = url.match(/releases\/([a-f0-9]{20})\//)[1];
      return url.endsWith("catalog-index.json")
        ? { ...data, detailBase: `artwork-details/${id}/` }
        : { ...corpus, revision: id };
    });
    const load = createCatalogLoader({ fetchJson });
    await load(revision);
    await load(revision);
    expect(fetchJson).toHaveBeenCalledTimes(2);
    await load(otherRevision);
    await load(revision);
    expect(fetchJson).toHaveBeenCalledTimes(6);
  });

  it("serves title search with CORS without downloading a full catalog when the text artifact is missing", async () => {
    const fetchJson = vi.fn(async (url) => {
      if (url.endsWith("catalog-index.json")) return data;
      throw Object.assign(new Error("Missing artifact"), { status: 404 });
    });
    const handler = createHandler({
      getCatalog: createCatalogLoader({ fetchJson }),
    });
    const response = await handler(event("城市景象", "keyword"), {});
    expect(response.statusCode).toBe(200);
    expect(response.headers["Access-Control-Allow-Origin"]).toBe(
      "https://anonbug.github.io",
    );
    expect(JSON.parse(response.body)).toMatchObject({
      results: [{ id: "city" }],
      message: expect.stringContaining("作品文字索引正在更新"),
    });
    expect(
      fetchJson.mock.calls.some(([url]) => url.endsWith("/catalog.json")),
    ).toBe(false);
  });

  it("recovers story search and invalidates cached empty results after the same release is backfilled", async () => {
    let clock = 10_000,
      ready = false;
    const fetchJson = vi.fn(async (url) => {
      if (url.endsWith("catalog-index.json")) return data;
      if (!ready)
        throw Object.assign(new Error("Not published yet"), { status: 404 });
      return corpus;
    });
    const handler = createHandler({
      getCatalog: createCatalogLoader({ fetchJson, now: () => clock }),
      now: () => clock,
      reserve: async () => null,
      plan: async (catalog) =>
        validatePlan(
          { contentTerms: ["焚毁"], evidenceGroups: [["焚毁"]] },
          catalog,
        ),
      review: async () => ({ matches: [{ n: 0, p: 0 }] }),
    });
    const request = event("焚毁");
    expect(JSON.parse((await handler(request, {})).body).total).toBe(0);
    clock += 1_100;
    expect(JSON.parse((await handler(request, {})).body).cached).toBe(true);
    ready = true;
    clock += 30_001;
    const result = JSON.parse((await handler(request, {})).body);
    expect(result.cached).not.toBe(true);
    expect(result.results[0]).toMatchObject({
      id: "city",
      evidence: { text: "城市被焚毁。" },
    });
    expect(result.message).not.toContain("作品文字索引正在更新");
    expect(
      fetchJson.mock.calls.filter(([url]) =>
        url.endsWith("catalog-index.json"),
      ),
    ).toHaveLength(1);
    expect(
      fetchJson.mock.calls.filter(([url]) =>
        url.endsWith("search-text-v1.json"),
      ),
    ).toHaveLength(2);
  });

  it("does not treat other source failures as an unpublished text artifact", async () => {
    const load = createCatalogLoader({
      fetchJson: async (url) => {
        if (url.endsWith("catalog-index.json")) return data;
        throw Object.assign(new Error("Forbidden"), { status: 403 });
      },
    });
    await expect(load(revision)).rejects.toMatchObject({ status: 403 });
  });
});
