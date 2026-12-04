import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,199}$/);
export const mediaPolicySchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: id,
    updatedAt: z.string().refine((value) => Number.isFinite(Date.parse(value))),
    entries: z
      .array(
        z.object({
          scope: z.enum(["artist", "work", "image"]),
          id,
          state: z.enum(["view_only", "hidden"]),
        }),
      )
      .max(50000),
  })
  .refine(
    (doc) =>
      new Set(doc.entries.map((e) => e.scope + ":" + e.id)).size ===
      doc.entries.length,
  );
export type MediaPolicy = z.infer<typeof mediaPolicySchema>;
export type MediaState = "normal" | "view_only" | "hidden";
export const MAX_POLICY_AGE = 10 * 60 * 1000;

export function createMediaPolicy(
  url: string,
  readJson: (url: string) => Promise<unknown>,
  now = Date.now,
) {
  let document: MediaPolicy | undefined,
    checkedAt = 0,
    pending: Promise<boolean> | undefined;
  let rules = new Map<string, MediaState>(),
    snapshot = "unavailable",
    retainCount = 0;
  let timer: ReturnType<typeof setInterval> | undefined,
    expiry: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>(),
    cacheKey = "where-is-art:media-policy:v1:" + url;
  const fresh = () =>
    !!document && now() >= checkedAt && now() - checkedAt < MAX_POLICY_AGE;
  const notify = () => {
    const next = (document?.revision || "") + ":" + fresh();
    if (next !== snapshot) {
      snapshot = next;
      for (const fn of listeners) fn();
    }
  };
  const install = (doc: MediaPolicy) => {
    document = doc;
    rules = new Map(doc.entries.map((e) => [e.scope + ":" + e.id, e.state]));
  };
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (
      cached &&
      Number.isFinite(cached.checkedAt) &&
      cached.checkedAt <= now()
    ) {
      install(mediaPolicySchema.parse(cached.document));
      checkedAt = cached.checkedAt;
    }
  } catch {
    /* Storage is optional. */
  }
  const arm = () => {
    clearTimeout(expiry);
    if (fresh()) {
      expiry = setTimeout(
        notify,
        Math.max(1, MAX_POLICY_AGE - (now() - checkedAt) + 1),
      );
      expiry.unref?.();
    }
  };
  notify();
  arm();
  const manager = {
    snapshot: () => snapshot,
    fresh,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    state: (
      image: { id: string; artworkId: string },
      artistIds: string[] = [],
    ): MediaState => {
      if (!fresh()) return "hidden";
      const states = [
        rules.get("image:" + image.id),
        rules.get("work:" + image.artworkId),
        ...artistIds.map((id) => rules.get("artist:" + id)),
      ];
      return states.includes("hidden")
        ? "hidden"
        : states.includes("view_only")
          ? "view_only"
          : "normal";
    },
    async refresh() {
      if (pending) return pending;
      pending = (async () => {
        try {
          const next = mediaPolicySchema.parse(
            await readJson(url + "?v=" + now()),
          );
          if (
            document?.revision === next.revision &&
            JSON.stringify(document.entries) !== JSON.stringify(next.entries)
          )
            throw Error("图片配置版本冲突");
          install(next);
          checkedAt = now();
          try {
            localStorage.setItem(
              cacheKey,
              JSON.stringify({ document, checkedAt }),
            );
          } catch {
            /* optional */
          }
        } catch {
          /* Preserve the last valid restrictions until expiry. */
        }
        arm();
        notify();
        return fresh();
      })();
      try {
        return await pending;
      } finally {
        pending = undefined;
      }
    },
    retain() {
      retainCount++;
      if (retainCount === 1) {
        if (!fresh()) void manager.refresh();
        timer = setInterval(onVisible, 60000);
        timer.unref?.();
        arm();
        window.addEventListener("focus", onVisible);
        window.document.addEventListener("visibilitychange", onVisible);
      }
      return () => {
        if (--retainCount === 0) manager.stop();
      };
    },
    stop() {
      clearInterval(timer);
      clearTimeout(expiry);
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onVisible);
        window.document.removeEventListener("visibilitychange", onVisible);
      }
    },
  };
  function onVisible() {
    if (window.document.visibilityState !== "hidden") void manager.refresh();
  }
  return manager;
}
export type MediaPolicyManager = ReturnType<typeof createMediaPolicy>;
