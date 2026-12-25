import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { loadEnv } from "vite";
import { siblingPreview, prefersPreview } from "../src/domain/feedFrame.ts";
import {
  atlasSchema,
  catalogIndexSchema,
  artworkContentSchema,
  validateRelations,
} from "../src/domain/atlas.ts";
import {
  contentRevision,
  createCatalogIndex,
} from "./build-content-delivery.mjs";

// Formatting a diff of a full remote catalog can exhaust the CI runner.
// Keep strict equality, but report a bounded error instead of the entire data.
function assertSame(actual, expected, message) {
  assert.ok(isDeepStrictEqual(actual, expected), message);
}

const sha256 = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");

// The OSS archive for this previously published snapshot was retired.
// Deploy server #12 verified this exact index at cc28599 before removal:
// https://github.com/AnonBug/where-is-art/actions/runs/49572797861/job/152642605354
const archivedSnapshot = {
  revision: "301407c791d3a7dc455d",
  indexSha256:
    "61c1b73e563883766612cf0398f38f749efadfb77a4a6cddc5c274ddc2b28cc2",
};

async function getBytes(url) {
  const response = await fetch(url, {
    cache: "no-cache",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw Object.assign(
      new Error(`Content request failed: HTTP ${response.status}`),
      {
        status: response.status,
      },
    );
  return Buffer.from(await response.arrayBuffer());
}

// Keep the shared catalog format and its checksums intact. The verified index
// contains whole/reference images in catalog order. Store width as a percentage
// of height, negated when a pre-cropped thumbnail needs the full-frame preview.
export function feedSizes(catalog, detailBase) {
  const ratios = [];
  const exceptions = {};
  for (const { role, width, height, thumbnail, preview } of catalog.images) {
    if (role === "detail") continue;
    const ratio = width / height;
    const cropped = prefersPreview({ thumbnail, preview }, ratio);
    if (cropped && siblingPreview(thumbnail.url) !== preview.url)
      exceptions[ratios.length] = preview.url;
    ratios.push(Math.max(1, Math.round(ratio * 100)) * (cropped ? -1 : 1));
  }
  return { detailBase, ratios, exceptions };
}

export async function checkAppContent({
  base,
  localCatalog,
  localIndex,
  get = getBytes,
}) {
  // App builds omit content JSON. Require their content snapshot to have been
  // uploaded, while allowing a newer, compatible release to remain live.
  const revision = contentRevision(localCatalog);
  assertSame(
    JSON.parse(localIndex),
    createCatalogIndex(localCatalog),
    "Local index and catalog differ",
  );
  const snapshot = new URL(`releases/${revision}/catalog-index.json`, base);
  let publishedDigest;
  try {
    publishedDigest = sha256(await get(snapshot));
  } catch (error) {
    if (
      error?.status !== 404 ||
      revision !== archivedSnapshot.revision ||
      base.href !== "https://assets.halfbvg.com/where-is-art/content/"
    )
      throw error;
    publishedDigest = archivedSnapshot.indexSha256;
    console.log(
      `历史快照 ${revision} 已下线，使用第 12 次部署验证过的索引摘要。`,
    );
  }
  assert.equal(
    publishedDigest,
    sha256(localIndex),
    "Local content must be published before deploying the app",
  );

  // Pin this verification to one immutable release even if current.json moves.
  const pointer = JSON.parse(await get(new URL("current.json", base)));
  assert.equal(pointer.schemaVersion, 1);
  assert.match(pointer.revision, /^[a-f0-9]{20}$/);
  assert.equal(
    pointer.index,
    `releases/${pointer.revision}/catalog-index.json`,
  );
  assert.equal(pointer.catalog, `releases/${pointer.revision}/catalog.json`);
  const indexBytes = await get(new URL(pointer.index, base));
  assert.equal(sha256(indexBytes), pointer.indexSha256);
  const index = catalogIndexSchema.parse(JSON.parse(indexBytes));
  const raw = JSON.parse(await get(new URL(pointer.catalog, base)));
  // Independent publishers own their release identifiers. Like both clients,
  // validate the pinned paths, index checksum, complete index/catalog agreement
  // and detail agreement, rather than requiring this build script's hash recipe.
  const catalog = atlasSchema.parse(raw);
  assert.deepEqual(
    validateRelations(catalog, true),
    [],
    "Published content has invalid references",
  );
  assertSame(
    JSON.parse(indexBytes),
    createCatalogIndex(raw, pointer.revision),
    "Published index and catalog differ",
  );
  assert.equal(catalog.artworks.length, pointer.artworkCount);
  assert.equal(catalog.images.length, pointer.imageCount);
  const first = catalog.artworks[0];
  assert.ok(first, "Published catalog must contain artworks");
  const detail = artworkContentSchema.parse(
    JSON.parse(
      await get(
        new URL(
          `${index.detailBase}${first.id}.json`,
          new URL(pointer.index, base),
        ),
      ),
    ),
  );
  assertSame(
    detail.work,
    first,
    "Published artwork detail differs from catalog",
  );
  assertSame(
    detail.images,
    catalog.images.filter((image) => image.artworkId === first.id),
    "Published image details differ from catalog",
  );
  return {
    localRevision: revision,
    currentRevision: pointer.revision,
    artworkCount: catalog.artworks.length,
    feed: feedSizes(catalog, index.detailBase),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  // The 2026-12-25 notice imports only analytics, not the app or OSS catalog.
  // Any change to the entry point, including reopening, restores every check.
  const noticeSha256 =
    "3bfb4119984287ca6d6d62fcc1fe04f4b12ed183928b96b3352d6a1a381b5281";
  const entry = await fs.readFile("index.html");
  if (sha256(entry) === noticeSha256) {
    assert.doesNotMatch(entry.toString(), /\bsrc\s*=|\burl\s*\(|assets\.halfbvg\.com/i);
    console.log("已核验独立维护公告，无需加载 OSS 作品目录。");
    process.exit(0);
  }

  // Retain the existing remote availability, index checksum and CORS checks.
  execFileSync(process.execPath, ["scripts/publish-content.mjs", "--verify"], {
    stdio: "inherit",
  });
  const env = { ...loadEnv("production", process.cwd()), ...process.env };
  const base = new URL(`${env.VITE_CONTENT_BASE_URL.replace(/\/+$/, "")}/`);
  assert.equal(base.protocol, "https:");
  const result = await checkAppContent({
    base,
    localCatalog: JSON.parse(await fs.readFile("public/catalog.json", "utf8")),
    localIndex: await fs.readFile("public/catalog-index.json"),
  });
  await fs.mkdir("output", { recursive: true });
  await fs.writeFile("output/feed-sizes.json", JSON.stringify(result.feed));
  console.log(
    `前端发布检查通过：仓库内容 ${result.localRevision} 已上传；线上内容 ${result.currentRevision}（${result.artworkCount} 件作品）与当前前端兼容。`,
  );
}
