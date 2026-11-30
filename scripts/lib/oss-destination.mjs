import assert from "node:assert/strict";

// Public delivery and authenticated storage use different endpoints.
export function ossDestination(base) {
  const url = new URL(base);
  assert(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash,
    "Invalid OSS public base",
  );
  const match = url.hostname.match(
    /^([a-z0-9-]+)\.oss-([a-z0-9-]+)\.aliyuncs\.com$/,
  );
  assert(
    match || url.hostname === "assets.halfbvg.com",
    "Unknown OSS public domain",
  );
  const bucket = match?.[1] || "halfbvg-art-assets";
  const region = match?.[2] || "cn-shanghai";
  return { destination: `oss://${bucket}${url.pathname}`, region };
}
