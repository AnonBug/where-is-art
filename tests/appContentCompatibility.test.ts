import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import full from "../public/catalog.json";
// @ts-expect-error Node publication helpers are JavaScript.
import { checkAppContent } from "../scripts/check-app-content.mjs";
// @ts-expect-error Node publication helpers are JavaScript.
import * as contentDelivery from "../scripts/build-content-delivery.mjs";
const { contentRevision, createCatalogIndex } = contentDelivery;

const work = full.artworks[0];
const local = {
  ...full,
  artworks: [work],
  images: full.images.filter((image) => image.artworkId === work.id),
  topics: [],
  holdings: [],
  venues: [],
};
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const digest = (value: Buffer) =>
  createHash("sha256").update(value).digest("hex");
function fixture(
  remote = structuredClone(local),
  revision = contentRevision(remote),
) {
  const index = createCatalogIndex(remote, revision);
  const pointer = {
    schemaVersion: 1,
    revision,
    index: `releases/${revision}/catalog-index.json`,
    catalog: `releases/${revision}/catalog.json`,
    indexSha256: digest(bytes(index)),
    artworkCount: remote.artworks.length,
    imageCount: remote.images.length,
  };
  const localIndex = bytes(createCatalogIndex(local));
  const files = new Map([
    [`releases/${contentRevision(local)}/catalog-index.json`, localIndex],
    [pointer.index, bytes(index)],
    [pointer.catalog, bytes(remote)],
    ["current.json", bytes(pointer)],
    [
      `releases/${revision}/${index.detailBase}${work.id}.json`,
      bytes({
        work: remote.artworks[0],
        images: remote.images.filter((image) => image.artworkId === work.id),
      }),
    ],
  ]);
  const check = () =>
    checkAppContent({
      base: new URL("https://example.com/"),
      localCatalog: local,
      localIndex,
      get: async (url: URL) => {
        const result = files.get(url.pathname.slice(1));
        if (!result) throw new Error("Missing published file");
        return result;
      },
    });
  return { files, pointer, index, check };
}

describe("app deployment with independently published content", () => {
  it("accepts larger original scans while still rejecting mismatched dimensions", async () => {
    const remote = structuredClone(local);
    remote.images[0].delivery.bytes = 62_292_852;
    await expect(fixture(remote).check()).resolves.toMatchObject({
      artworkCount: 1,
    });
    remote.images[0].delivery.width += 1;
    await expect(fixture(remote).check()).rejects.toThrow(
      "Published content has invalid references",
    );
  });

  it.each([2, 3])(
    "accepts a compatible published work with %i full/reference views",
    async (count) => {
      const remote = structuredClone(local);
      const primary = remote.images[0];
      for (let i = 1; i < count; i++)
        remote.images.push({
          ...primary,
          id: `${primary.id}-reference-${i}`,
          role: "reference",
          order: i,
        });
      await expect(fixture(remote).check()).resolves.toMatchObject({
        artworkCount: 1,
      });
    },
  );

  it.each(["missing-primary", "duplicate-image"])(
    "rejects invalid image relations even with multiple views allowed: %s",
    async (problem) => {
      const remote = structuredClone(local);
      if (problem === "missing-primary") remote.images = [];
      else remote.images.push({ ...remote.images[0] });
      await expect(fixture(remote).check()).rejects.toThrow(
        "Published content has invalid references",
      );
    },
  );

  it("accepts an independent publisher's revision while checking the pinned index and detail contents", async () => {
    const current = fixture(structuredClone(local), "a".repeat(20));
    await expect(current.check()).resolves.toMatchObject({
      currentRevision: "a".repeat(20),
    });
  });
  it("accepts published rights metadata without changing legacy index shapes", async () => {
    const legacy = fixture();
    expect(legacy.index.images[0]).not.toHaveProperty("rights");
    expect(legacy.index.images[0]).not.toHaveProperty("publicationStatus");
    const remote = structuredClone(local);
    const rights = {
      version: 1,
      display: true,
      download: false,
      reason: "attribution",
    };
    Object.assign(remote.images[0], { publicationStatus: "cleared", rights });
    const current = fixture(remote);
    expect(current.index.images[0]).toMatchObject({
      publicationStatus: "cleared",
      rights,
    });
    await expect(current.check()).resolves.toMatchObject({
      currentRevision: contentRevision(remote),
    });
  });

  it("rejects independently hashed rights changes in the index with a bounded error", async () => {
    const remote = structuredClone(local);
    Object.assign(remote.images[0], {
      rights: {
        version: 1,
        display: true,
        download: false,
        reason: "attribution",
      },
    });
    const { files, pointer, index, check } = fixture(remote);
    index.images[0].rights = { ...index.images[0].rights, download: true };
    files.set(pointer.index, bytes(index));
    files.set(
      "current.json",
      bytes({ ...pointer, indexSha256: digest(bytes(index)) }),
    );
    await expect(check()).rejects.toThrow("Published index and catalog differ");
    try {
      await check();
    } catch (error) {
      expect(String(error).length).toBeLessThan(300);
    }
  });

  it("accepts the same release and a newer compatible live release", async () => {
    await expect(fixture().check()).resolves.toMatchObject({
      currentRevision: contentRevision(local),
    });
    const remote = structuredClone(local);
    remote.artworks[0].title += " · updated";
    remote.artworks.push({ ...work, id: "new-work" });
    remote.images.push(
      ...local.images.map((image) => ({
        ...image,
        id: `new-${image.id}`,
        artworkId: "new-work",
      })),
    );
    await expect(fixture(remote).check()).resolves.toMatchObject({
      localRevision: contentRevision(local),
      currentRevision: contentRevision(remote),
      artworkCount: 2,
    });
  });

  it("still rejects local content that was never uploaded", async () => {
    const remote = structuredClone(local);
    remote.artworks[0].title += " · updated";
    const { files, check } = fixture(remote);
    files.delete(`releases/${contentRevision(local)}/catalog-index.json`);
    await expect(check()).rejects.toThrow("Missing published file");
  });

  it("checks the retired snapshot against its verified digest and still validates live data", async () => {
    const { files, pointer } = fixture();
    const archived = bytes(createCatalogIndex(full));
    const missing = Object.assign(new Error("Not found"), { status: 404 });
    const checkArchive = (localIndex = archived, failure = missing) =>
      checkAppContent({
        base: new URL("https://assets.halfbvg.com/where-is-art/content/"),
        localCatalog: full,
        localIndex,
        get: async (url: URL) => {
          const value = files.get(url.pathname.split("/content/")[1]);
          if (!value) throw failure;
          return value;
        },
      });
    // A later repository catalog still needs its own published snapshot.
    if (contentRevision(full) !== "301407c791d3a7dc455d") {
      await expect(checkArchive()).rejects.toThrow("Not found");
      return;
    }
    await expect(checkArchive()).resolves.toMatchObject({
      currentRevision: pointer.revision,
    });
    await expect(
      checkArchive(Buffer.concat([archived, Buffer.from(" ")])),
    ).rejects.toThrow("Local content must be published");
    await expect(
      checkArchive(
        archived,
        Object.assign(new Error("Service unavailable"), { status: 503 }),
      ),
    ).rejects.toThrow("Service unavailable");
    files.delete(pointer.index);
    await expect(checkArchive()).rejects.toThrow("Not found");
  });

  it("rejects unsupported live schemas", async () => {
    const { files, pointer, check } = fixture();
    files.set("current.json", bytes({ ...pointer, schemaVersion: 2 }));
    await expect(check()).rejects.toThrow();
  });

  it("rejects corrupt indexes and catalogs", async () => {
    const remote = structuredClone(local);
    remote.artworks[0].title += " · updated";
    const a = fixture(remote);
    a.files.set(a.pointer.index, bytes({}));
    await expect(a.check()).rejects.toThrow();
    const b = fixture();
    const changed = structuredClone(local);
    changed.artworks[0].title += " · corrupted";
    b.files.set(b.pointer.catalog, bytes(changed));
    await expect(b.check()).rejects.toThrow(
      "Published index and catalog differ",
    );
  });

  it("rejects content formats the current viewer cannot read", async () => {
    const remote = structuredClone(local);
    remote.images[0].delivery.kind = "unsupported-format";
    await expect(fixture(remote).check()).rejects.toThrow();
  });

  it("rejects a validly hashed release with broken artwork references", async () => {
    const remote = structuredClone(local);
    remote.images[0].artworkId = "missing-work";
    await expect(fixture(remote).check()).rejects.toThrow(
      "Published content has invalid references",
    );
  });

  it("rejects an index inconsistent with its catalog even when the checksum matches", async () => {
    const remote = structuredClone(local);
    remote.artworks[0].title += " · updated";
    const { files, pointer, index, check } = fixture(remote);
    index.artworks[0].title = "Different title in summary";
    files.set(pointer.index, bytes(index));
    files.set(
      "current.json",
      bytes({ ...pointer, indexSha256: digest(bytes(index)) }),
    );
    await expect(check()).rejects.toThrow("Published index and catalog differ");
  });

  it("rejects detail payloads that disagree with their pinned catalog", async () => {
    const { files, pointer, index, check } = fixture();
    files.set(
      `releases/${pointer.revision}/${index.detailBase}${work.id}.json`,
      bytes({ work: { ...work, title: "Wrong detail" }, images: local.images }),
    );
    await expect(check()).rejects.toThrow();
  });
});
