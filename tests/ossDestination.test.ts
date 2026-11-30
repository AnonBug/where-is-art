import { expect, it } from "vitest";
// @ts-expect-error Node publisher helper is plain JavaScript.
import { ossDestination } from "../scripts/lib/oss-destination.mjs";
// @ts-expect-error Node CSV parser is plain JavaScript.
import { mediaPath } from "../scripts/lib/oss-csv.mjs";

it.each([
  "assets.halfbvg.com",
  "halfbvg-art-assets.oss-cn-shanghai.aliyuncs.com",
])(
  "maps %s to the same authenticated storage destination and media path",
  (host) => {
    expect(ossDestination(`https://${host}/where-is-art/content/`)).toEqual({
      destination: "oss://halfbvg-art-assets/where-is-art/content/",
      region: "cn-shanghai",
    });
    expect(
      mediaPath(`https://${host}/where-is-art/media/sample/preview.webp`),
    ).toBe("media/sample/preview.webp");
  },
);
it.each([
  "https://assets.halfbvg.com.evil.test/",
  "http://assets.halfbvg.com/",
  "https://user@assets.halfbvg.com/",
  "https://assets.halfbvg.com/?x=1",
])("rejects an unrecognized or unsafe publication base %s", (url) => {
  expect(() => ossDestination(url)).toThrow();
});
