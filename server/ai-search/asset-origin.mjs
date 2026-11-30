export const ASSET_ORIGIN = "https://assets.halfbvg.com";
export const LEGACY_ASSET_ORIGIN =
  "https://halfbvg-art-assets.oss-cn-shanghai.aliyuncs.com";

// Resolve our old public URLs at read time; immutable documents retain their
// original bytes so registry revisions and SHA-256 checks remain valid.
export function publicAssetUrl(value) {
  return value.startsWith(`${LEGACY_ASSET_ORIGIN}/`)
    ? ASSET_ORIGIN + value.slice(LEGACY_ASSET_ORIGIN.length)
    : value;
}
