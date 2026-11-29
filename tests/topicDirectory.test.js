import { describe, expect, it } from "vitest";
import { createCatalogIndex } from "../scripts/build-content-delivery.mjs";

const catalog = {
  version: "1",
  updatedAt: "2026-11-29",
  periods: [],
  artists: [],
  artworks: [{ id: "one", title: "作品", artistIds: [] }],
  images: [],
  venues: [],
  holdings: [],
  topics: [
    {
      id: "new-exhibition",
      title: "新专题",
      description: "",
      artworkIds: ["one"],
    },
  ],
};

describe("shared topic directory", () => {
  it("preserves curated topics and source order for both clients", () => {
    const data = {
      ...catalog,
      topics: [...catalog.topics, { ...catalog.topics[0], id: "signature" }],
    };
    expect(createCatalogIndex(data).topics).toEqual(data.topics);
  });
  it("rejects ingestion batches without removing any of their artworks", () => {
    for (const id of [
      "masters-expansion-20261128-batch-1",
      "china-complete-20261129-batch-110",
      "western-complete-20261129-batch-136",
    ]) {
      const data = structuredClone(catalog);
      data.topics.push({ ...data.topics[0], id, title: "补入第十一、十二开" });
      expect(() => createCatalogIndex(data)).toThrow(/入库批次不能作为专题/);
      expect(data.artworks).toEqual(catalog.artworks);
    }
  });
});
