import { expect, it, vi } from "vitest";
import {
  loadCatalog,
  artworkContentUrl,
} from "../src/infrastructure/contentDelivery";
import { artworkContentSchema, scopeWorks } from "../src/domain/atlas";
import { artworkDownload } from "../src/domain/artworkDownload";

it.skipIf(!process.env.VERIFY_LIVE_OSS)(
  "reads every Dali/Magritte list image and detail from live OSS with downloading disabled",
  async () => {
    vi.stubEnv(
      "VITE_CONTENT_BASE_URL",
      "https://assets.halfbvg.com/where-is-art/content/",
    );
    const index = await loadCatalog();
    try {
      expect(index.media?.policy.fresh()).toBe(true);
      for (const artist of ["dali", "magritte"]) {
        const works = scopeWorks(index, "artist:" + artist);
        expect(works.length).toBeGreaterThan(0);
        for (const work of works) {
          expect(
            index.images.some((i) => i.artworkId === work.id),
            work.id,
          ).toBe(true);
          const response = await fetch(artworkContentUrl(index, work.id));
          expect(response.ok).toBe(true);
          const data = index.media!.project(
            index.media!.merge(
              artworkContentSchema.parse(await response.json()),
            ),
          );
          expect(data.images.length, work.id).toBeGreaterThan(0);
          for (const image of data.images)
            expect(
              artworkDownload(data.work, image, artist),
              image.id,
            ).toBeUndefined();
        }
        console.log(
          artist,
          works.length,
          "works with images; downloads disabled",
        );
      }
    } finally {
      index.media?.policy.stop();
      vi.unstubAllEnvs();
    }
  },
  60000,
);
