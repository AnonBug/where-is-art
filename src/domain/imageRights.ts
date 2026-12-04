import type { ImageAsset, BrowseAtlas } from "./atlas";

// Same saving rules as the mini program. Operational browsing permission is
// never evidence that a work, or the institution's photograph, is reusable.
export function mayDownload(
  image: ImageAsset,
  artists: BrowseAtlas["artists"],
) {
  if (
    image.publicationStatus !== "cleared" ||
    image.rights?.version !== 1 ||
    !image.rights.display ||
    !image.rights.download ||
    image.displayPermission ||
    !image.credit ||
    !/^https?:\/\//.test(image.sourceUrl) ||
    !image.licenseUrl
  )
    return false;
  if (
    artists.some((a) => {
      const years = a.lifeLabel.match(/\d{3,4}/g) || [];
      return (
        years.length >= 2 &&
        Number(years.at(-1)) > new Date().getUTCFullYear() - 51
      );
    })
  )
    return false;
  if (
    /待核|待确认|未确认|美国公有|PD-US|以来源页为准/i.test(
      (image.licenseLabel || "") + (image.usageTerms || ""),
    )
  )
    return false;
  const url = image.licenseUrl
    .replace(/^http:/, "https:")
    .split(/[?#]/)[0]
    .replace(/\/(deed\.[a-z_-]+|legalcode)(?:\/)?$/i, "")
    .replace(/\/$/, "");
  const publicLabel = /CC0|Public\s*domain|公有领域|公共领域/i.test(
    image.licenseLabel || "",
  );
  const evidence =
    /^https:\/\/creativecommons\.org\/publicdomain\/(zero|mark)\/1\.0$/i.test(
      url,
    ) ||
    (/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(url) &&
      /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(
        image.sourceUrl,
      )) ||
    (/^https:\/\/www\.metmuseum\.org\/policies\/image-resources$/i.test(url) &&
      /^https:\/\/www\.metmuseum\.org\//.test(image.sourceUrl)) ||
    (/^https:\/\/www\.nga\.gov\/(artworks\/free-images-and-open-access|open-access-images\.html)$/i.test(
      url,
    ) &&
      /^https:\/\/www\.nga\.gov\//.test(image.sourceUrl));
  return publicLabel && evidence;
}
