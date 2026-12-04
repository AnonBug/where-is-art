import { describe, expect, it, vi } from "vitest";
import { createHandler } from "./index.mjs";
import {
  prepareCatalog,
  validatePlan,
  keywordSearch,
  catalogKeywordMatches,
  mergeKeywordMatches,
  searchCatalog,
} from "./search.mjs";

const revision = "a".repeat(20);
// Like the live Guernica record, the image is absent from catalog-index.json;
// clients obtain it from media-archive.json. Search only returns metadata IDs.
const data = {
  artists: [{ id: "picasso", name: "巴勃罗·毕加索" }],
  topics: [],
  venues: [
    {
      id: "reina",
      name: "索菲亚王后艺术中心",
      city: "马德里",
      country: "西班牙",
    },
  ],
  artworks: [
    {
      id: "picasso-q175036",
      title: "格尔尼卡",
      artistIds: ["picasso"],
      imageStatus: "unavailable",
    },
    { id: "study", title: "格尔尼卡习作", artistIds: ["picasso"] },
    { id: "other", title: "哭泣的女人", artistIds: ["picasso"] },
  ],
  images: [{ artworkId: "other", role: "whole" }],
  holdings: [{ artworkId: "picasso-q175036", venueId: "reina" }],
};
const catalog = prepareCatalog(data, revision);
const event = (query, mode = "ai") => ({
  rawPath: "/api/ai-search",
  requestContext: { http: { method: "POST", sourceIp: "192.0.2.1" } },
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ query, mode, revision }),
});
const ids = (result) => result.results.map((item) => item.id);

describe("keyword recall within AI search", () => {
  it("indexes metadata regardless of main-catalog image availability", () => {
    expect(ids(keywordSearch(catalog, "格尔尼卡"))).toEqual([
      "picasso-q175036",
      "study",
    ]);
    expect(
      ids(
        searchCatalog(
          catalog,
          validatePlan({ artistIds: ["picasso"] }, catalog),
          "毕加索",
        ),
      ),
    ).toHaveLength(3);
  });

  it("returns exact titles before model rewriting, quota reservation or semantic review", async () => {
    const plan = vi.fn(),
      reserve = vi.fn(),
      review = vi.fn();
    const handler = createHandler({
      getCatalog: async () => catalog,
      plan,
      reserve,
      review,
    });
    const response = await handler(event("格尔尼卡"), {});
    const result = JSON.parse(response.body);
    expect(response.statusCode).toBe(200);
    expect(result).toMatchObject({ mode: "keyword", revision, total: 2 });
    expect(ids(result)).toEqual(["picasso-q175036", "study"]);
    expect(plan).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
    expect(result.results[0]).not.toHaveProperty("exact");
  });

  it.each([
    { terms: ["Guernica"] },
    { unsupported: true },
    { contentTerms: ["战争"], evidenceGroups: [["战争"]] },
  ])(
    "retains literal partial-name hits when AI loses the query: %j",
    async (value) => {
      const handler = createHandler({
        getCatalog: async () => catalog,
        reserve: async () => null,
        plan: async () => validatePlan(value, catalog),
      });
      const result = JSON.parse((await handler(event("格尔尼"), {})).body);
      expect(ids(result)).toEqual(["picasso-q175036", "study"]);
      expect(result.total).toBe(2);
      expect(result.message).not.toMatch(/未找到|不支持/);
    },
  );

  it("combines complete metadata keywords, not isolated words from a semantic constraint", () => {
    expect(
      catalogKeywordMatches(catalog, "毕加索 马德里").map((item) => item.id),
    ).toEqual(["picasso-q175036"]);
    expect(catalogKeywordMatches(catalog, "毕加索 不要 格尔尼卡")).toEqual([]);
    expect(
      catalogKeywordMatches(catalog, "像格尔尼卡一样表现战争的画"),
    ).toEqual([]);
  });

  it("merges and deduplicates nonempty semantic results without dropping direct matches", async () => {
    const handler = createHandler({
      getCatalog: async () => catalog,
      reserve: async () => null,
      plan: async () =>
        validatePlan({ terms: ["格尔尼卡习作", "哭泣"] }, catalog),
    });
    const result = JSON.parse((await handler(event("格尔尼"), {})).body);
    expect(ids(result)).toEqual(["picasso-q175036", "study", "other"]);
    expect(result.total).toBe(3);
  });

  it("preserves semantic evidence and counts the full union before the 30-result cap", () => {
    const matches = Array.from({ length: 40 }, (_, n) => ({
      id: `w${n}`,
      exact: false,
      reason: "关键词匹配",
    }));
    const evidence = { field: "story", text: "原文", sources: [] };
    const result = mergeKeywordMatches(matches, {
      results: [
        { id: "w0", reason: "依据故事匹配", evidence },
        { id: "extra", reason: "扩展匹配" },
      ],
      total: 2,
    });
    expect(result.total).toBe(41);
    expect(result.results).toHaveLength(30);
    expect(result.results[0].evidence).toEqual(evidence);
  });

  it("does not let an exact title bypass the HTTP rate limit", async () => {
    const handler = createHandler({
      getCatalog: async () => catalog,
      now: () => 10000,
    });
    expect((await handler(event("格尔尼卡"), {})).statusCode).toBe(200);
    expect((await handler(event("格尔尼卡"), {})).statusCode).toBe(429);
  });
});
