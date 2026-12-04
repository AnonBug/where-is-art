// Prepare a two-file search fix against live FC code, preserving separately
// deployed interpretation/proxy modules and every function setting.
// node scripts/patch-ai-search.mjs <base-commit>
// node scripts/patch-ai-search.mjs --publish <prepared-directory>
import { execFileSync, spawnSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";

const files = ["index.mjs", "search.mjs"];
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const publishing = process.argv[2] === "--publish";
const directory = resolve(
  publishing ? process.argv[3] : `output/search-patch-${Date.now()}`,
);
mkdirSync(directory, { recursive: true, mode: 0o700 });
function call(action, body) {
  const request = join(directory, "request.private.json");
  const args = [
    "fc",
    action,
    "--region",
    "cn-shanghai",
    "--functionName",
    "where-is-art-ai-search",
  ];
  try {
    if (body) {
      writeFileSync(request, JSON.stringify(body), { mode: 0o600 });
      args.push("--body-file", request);
    }
    const result = spawnSync("aliyun", args, {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    if (result.status !== 0)
      throw Error(`${action} failed; private details withheld`);
    return JSON.parse(result.stdout);
  } finally {
    if (body) rmSync(request, { force: true });
  }
}
async function liveCode() {
  const { url } = call("GetFunctionCode");
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error("Cannot read live function code");
  return Buffer.from(await response.arrayBuffer());
}
function settingsHash(config) {
  return sha(
    JSON.stringify(
      Object.fromEntries(
        [
          "environmentVariables",
          "runtime",
          "handler",
          "memorySize",
          "cpu",
          "timeout",
          "diskSize",
          "internetAccess",
          "instanceConcurrency",
          "role",
          "vpcConfig",
        ].map((key) => [key, config[key]]),
      ),
    ),
  );
}
try {
  if (publishing) {
    const manifest = JSON.parse(
      readFileSync(join(directory, "manifest.json"), "utf8"),
    );
    const zip = readFileSync(join(directory, "candidate.zip"));
    if (sha(zip) !== manifest.candidateZip)
      throw Error("Candidate changed after verification");
    if (sha(await liveCode()) !== manifest.beforeZip)
      throw Error("Live code changed; prepare a new patch");
    const beforeSettings = settingsHash(call("GetFunction"));
    call("UpdateFunction", { code: { zipFile: zip.toString("base64") } });
    if (settingsHash(call("GetFunction")) !== beforeSettings)
      throw Error(
        "Function settings changed during deployment; inspect before continuing",
      );
    const deployed = join(directory, "deployed.zip");
    writeFileSync(deployed, await liveCode(), { mode: 0o600 });
    for (const name of files) {
      const actual = execFileSync("unzip", ["-p", deployed, name]);
      if (sha(actual) !== manifest.files[name])
        throw Error(`Deployed ${name} does not match candidate`);
    }
    writeFileSync(
      join(directory, "deployment.json"),
      JSON.stringify(
        {
          deployedAt: new Date().toISOString(),
          files,
          settingsPreserved: true,
        },
        null,
        2,
      ),
    );
    console.log(
      "Search fix deployed and verified; function settings preserved.",
    );
  } else {
    const base = process.argv[2];
    if (!/^[a-f0-9]{7,40}$/.test(base || ""))
      throw Error("Provide a reviewed base commit SHA");
    const patch = execFileSync("git", [
      "diff",
      "--no-ext-diff",
      base,
      "--",
      ...files.map((name) => `server/ai-search/${name}`),
    ]);
    if (!patch.length) throw Error("No search changes to deploy");
    const patchFile = join(directory, "search.patch");
    writeFileSync(patchFile, patch);
    const before = await liveCode();
    const beforeZip = join(directory, "before.zip"),
      candidateZip = join(directory, "candidate.zip");
    const code = join(directory, "code");
    mkdirSync(code, { recursive: true, mode: 0o700 });
    writeFileSync(beforeZip, before, { mode: 0o600 });
    execFileSync("unzip", ["-q", beforeZip, "-d", code]);
    const beforeHashes = Object.fromEntries(
      files.map((name) => [name, sha(readFileSync(join(code, name)))]),
    );
    // An isolated non-repository directory permits only these relative patch
    // paths. git apply rejects mismatched live hunks rather than overwriting them.
    const applyOptions = {
      cwd: code,
      stdio: "pipe",
      // output/ is inside the source worktree. Prevent git from discovering
      // that parent and silently skipping paths outside its current prefix.
      env: { ...process.env, GIT_CEILING_DIRECTORIES: directory },
    };
    execFileSync("git", ["apply", "--check", "-p3", patchFile], applyOptions);
    execFileSync("git", ["apply", "-p3", patchFile], applyOptions);
    for (const name of files) {
      if (sha(readFileSync(join(code, name))) === beforeHashes[name])
        throw Error(`Patch did not change ${name}`);
    }
    copyFileSync(beforeZip, candidateZip);
    execFileSync("zip", ["-q", candidateZip, ...files], {
      cwd: code,
      stdio: "pipe",
    });
    const hashes = Object.fromEntries(
      files.map((name) => [name, sha(readFileSync(join(code, name)))]),
    );
    writeFileSync(
      join(directory, "manifest.json"),
      JSON.stringify(
        {
          base,
          beforeZip: sha(before),
          candidateZip: sha(readFileSync(candidateZip)),
          files: hashes,
        },
        null,
        2,
      ),
    );
    console.log(`Prepared for review and testing: ${directory}`);
  }
} catch (error) {
  // CLI exceptions can include credentials or signed download URLs.
  console.error(
    error.status !== undefined || error.stdout || error.stderr
      ? "Patch command failed; private details withheld"
      : error.message,
  );
  process.exitCode = 1;
}
