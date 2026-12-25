import { miniApp } from "./config";

const key = "where-is-art:miniapp:v1";
const cooldownKey = key + ":until";

// A tab session survives reloads and hash navigation. Persist only the
// previous-visit marker and cooldown across independent sessions.
export function createVisit() {
  let returning = false;
  let shown = false;
  let zoomed = false;
  let elapsed = 0;
  let visibleSince = document.hidden ? null : performance.now();
  const works = new Set<string>();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    returning = saved ? saved.returning === true : !!localStorage.getItem(key);
    shown = saved?.shown === true;
    zoomed = saved?.zoomed === true;
    if (Number.isFinite(saved?.elapsed)) elapsed = saved.elapsed;
    if (Array.isArray(saved?.works))
      for (const id of saved.works) if (typeof id === "string") works.add(id);
    localStorage.setItem(key, "1");
  } catch {
    // Storage may be blocked. Never interrupt browsing.
  }
  function save() {
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          returning,
          shown,
          zoomed,
          elapsed,
          works: [...works],
        }),
      );
    } catch {
      // Keep this page's state in memory.
    }
  }
  save();
  function activeMs() {
    return (
      elapsed + (visibleSince === null ? 0 : performance.now() - visibleSince)
    );
  }
  function visibility() {
    elapsed = activeMs();
    visibleSince = document.hidden ? null : performance.now();
    save();
  }
  return {
    visibility,
    view(id: string) {
      if (works.has(id)) return;
      works.add(id);
      save();
    },
    zoom() {
      if (zoomed) return;
      zoomed = true;
      save();
    },
    stats() {
      return { artworks: works.size, seconds: Math.floor(activeMs() / 1000) };
    },
    reason() {
      if (!miniApp.autoEnabled || shown || document.hidden || !works.size)
        return;
      try {
        if (Number(localStorage.getItem(cooldownKey)) > Date.now()) return;
      } catch {
        // If the cooldown cannot be checked, keep the manual entry only.
        return;
      }
      if (works.size >= miniApp.artworkThreshold) return "artwork_count";
      if (zoomed && activeMs() >= miniApp.activeSeconds * 1000)
        return "active_zoom";
      if (returning) return "return_visit";
    },
    show() {
      shown = true;
      save();
    },
    suppress(days: number) {
      try {
        const until = Date.now() + days * 86400000;
        // Closing after copying must never shorten the 30-day cooldown.
        if (!(Number(localStorage.getItem(cooldownKey)) >= until))
          localStorage.setItem(cooldownKey, String(until));
      } catch {
        // shown still prevents another automatic prompt on this page.
      }
    },
  };
}

export function referral(referrer: string) {
  const unknown = { referrer: "", source: "unknown" };
  try {
    const { origin, hostname, pathname, protocol } = new URL(referrer);
    if (origin === location.origin || !/^https?:$/.test(protocol))
      return unknown;
    const from = (domain: string) =>
      hostname === domain || hostname.endsWith("." + domain);
    let source = "other";
    if (from("ruanyifeng.com")) source = "ruanyifeng";
    else if (
      hostname === "github.com" &&
      /^\/ruanyf\/weekly(?:\/|$)/i.test(pathname)
    )
      source = "github_weekly";
    else if (from("weixin.qq.com") || from("wechat.com")) source = "wechat";
    // Never upload arbitrary paths, query strings or fragments.
    return { referrer: origin, source };
  } catch {
    return unknown;
  }
}
