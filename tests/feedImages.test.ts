import { describe, expect, it } from "vitest";
import { frameRatio } from "../src/domain/feedFrame";
import type { ImageSummary } from "../src/domain/atlas";
import {
  feedFrame,
  feedSource,
  measureFeedImage,
  rememberFeedSizes,
} from "../src/infrastructure/feedImages";
// @ts-expect-error Node publication helpers are JavaScript.
import { feedSizes } from "../scripts/check-app-content.mjs";

const image = (): ImageSummary => ({
  id: "example",
  role: "whole",
  artworkId: "artwork",
  thumbnail: { url: "media/example/thumb.webp" },
});
const landscape = {
  ...image(),
  width: 6000,
  height: 4000,
  thumbnail: { url: "media/example/thumb.webp", width: 320, height: 320 },
  preview: { url: "media/example/preview.webp", width: 1280, height: 853 },
};

describe("artwork feed covers", () => {
  it("keeps ordinary proportions and limits long scrolls in both directions", () => {
    expect([0.2, 0.82, 1, 1.55, 23].map(frameRatio)).toEqual([
      0.75, 0.82, 1, 1.55, 2,
    ]);
  });

  it("restores legacy crops, skipping details and matching only the verified index", () => {
    const other = {
      ...landscape,
      role: "reference",
      preview: { ...landscape.preview, url: "media/alternate.jpg" },
    };
    const images = [landscape, { ...landscape, role: "detail" }, other];
    const sizes = feedSizes({ images }, "v1");
    const index = { images: [image(), image()], detailBase: "v2" };
    rememberFeedSizes(index, sizes);
    expect(feedFrame(index.images[0])).toBeUndefined();
    index.detailBase = "v1";
    rememberFeedSizes(index, sizes);
    expect(feedFrame(index.images[0])).toEqual({
      ratio: 1.5,
      preview: landscape.preview.url,
    });
    expect(feedFrame(index.images[1])?.preview).toBe(other.preview.url);
  });

  it("keeps uncropped thumbnails and sharp details of extremely long scrolls", () => {
    expect(
      feedFrame({
        ...landscape,
        thumbnail: { ...landscape.thumbnail, width: 480 },
      })?.preview,
    ).toBeUndefined();
    const scroll = {
      ...landscape,
      width: 11902,
      height: 505,
      preview: { ...landscape.preview, height: 54 },
    };
    expect(feedFrame(scroll)?.preview).toBeUndefined();
    expect(frameRatio(feedFrame(scroll)!.ratio)).toBe(2);
    expect(feedFrame(landscape)?.preview).toBe(landscape.preview.url);
  });

  it("learns dimensions when the catalog has advanced, without changing the image record", () => {
    const summary = image();
    measureFeedImage(summary, 0, 0);
    expect(feedFrame(summary)).toBeUndefined();
    measureFeedImage(summary, 280, 320);
    expect(feedFrame(summary)?.ratio).toBe(0.875);
    expect(summary).toEqual(image());
  });

  it("only requests smaller derivatives for the site's own plain preview URLs", () => {
    const url =
      "https://assets.halfbvg.com/where-is-art/media/example/preview.webp";
    expect(feedSource(url, 1.5)).toContain("w_640,h_640");
    expect(feedSource(url + "?signed", 1.5)).toBe(url + "?signed");
    expect(feedSource("https://example.org/preview.jpg", 1)).toBe(
      "https://example.org/preview.jpg",
    );
  });
});
