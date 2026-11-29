import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import {
  trackSearch,
  trackSearchSelection,
} from "../../infrastructure/analytics";
import { z } from "zod";
import {
  artistLabel,
  primaryImage,
  workVenues,
  type ArtworkSummary,
  type BrowseAtlas,
} from "../../domain/atlas";
import { ArtworkImage, Icon } from "../../shared/ui";
import s from "./AiSearch.module.scss";

const evidenceSchema = z.object({
  field: z.enum([
    "description",
    "background",
    "story",
    "looking",
    "visual_description",
    "visual_emotion",
  ]),
  label: z.string(),
  text: z.string().max(500),
  sources: z
    .array(
      z.object({
        label: z.string(),
        url: z
          .string()
          .url()
          .refine((url) => /^https?:\/\//.test(url)),
      }),
    )
    .max(3),
});
const responseSchema = z.object({
  revision: z.string(),
  mode: z.enum(["ai", "keyword"]),
  total: z.number().int().nonnegative(),
  message: z.string(),
  semantic: z.boolean().optional(),
  visualCount: z.number().int().nonnegative().optional(),
  results: z
    .array(
      z.object({
        id: z.string(),
        reason: z.string(),
        evidence: evidenceSchema.optional(),
        supportingEvidence: z.array(evidenceSchema).max(1).optional(),
      }),
    )
    .max(30),
});
type SearchResult = z.infer<typeof responseSchema>;
export const useAiSearch = create<{
  open: boolean;
  query: string;
  result: SearchResult | null;
}>(() => ({ open: false, query: "", result: null }));

export function AiSearch({
  data,
  revision,
  onSelect,
  endpoint = import.meta.env.VITE_AI_SEARCH_URL,
}: {
  data: BrowseAtlas;
  revision?: string;
  onSelect: (work: ArtworkSummary) => void;
  endpoint?: string;
}) {
  const { query, result } = useAiSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const visibleResult = result?.revision === revision ? result : null;
  const works = (visibleResult?.results ?? [])
    .map((item) => data.artworks.find((work) => work.id === item.id))
    .filter((work) => work !== undefined);
  async function search(value: string) {
    if (!value.trim() || busy) return;
    useAiSearch.setState({ query: value, result: null });
    setError("");
    if (!endpoint) {
      setError("搜索暂未开放，请稍后再试");
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort("timeout"), 55_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: value.trim(),
          revision,
          mode: "ai",
          visualAnnotations: true,
        }),
        signal: controller.signal,
        credentials: "omit",
      });
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? "搜索太快，请稍等片刻再试"
            : "搜索暂时不可用，请稍后重试",
        );
      const parsed = responseSchema.parse(await response.json());
      if (revision && parsed.revision !== revision)
        throw new Error("作品目录已更新，请刷新页面后重试");
      if (!controller.signal.aborted) {
        useAiSearch.setState({ result: parsed });
        trackSearch(parsed.mode, parsed.total);
      }
    } catch (cause) {
      if (!controller.signal.aborted || controller.signal.reason === "timeout")
        setError(
          controller.signal.reason === "timeout"
            ? "搜索用时较久，请重试"
            : cause instanceof Error &&
                !(cause instanceof TypeError) &&
                !(cause instanceof z.ZodError)
              ? cause.message
              : "网络暂时无法连接，请稍后重试",
        );
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) setBusy(false);
    }
  }
  return (
    <section className={s.panel} aria-label="AI 搜索">
      <div className={s.heading}>
        <button
          className={s.back}
          onClick={() => useAiSearch.setState({ open: false })}
        >
          <Icon name="back" size={16} /> 返回目录
        </button>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            void search(query);
          }}
          className={s.form}
        >
          <textarea
            id="art-ai-query"
            aria-label="搜索全部作品"
            rows={2}
            maxLength={200}
            value={query}
            placeholder="描述你想找的画"
            onChange={(event) =>
              useAiSearch.setState({ query: event.target.value })
            }
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void search(query);
              }
            }}
          />
          <button type="submit" disabled={busy || !query.trim()}>
            <Icon name="search" size={16} />
            {busy ? "正在查找…" : "搜索"}
          </button>
        </form>
      </div>
      <div className={s.results} aria-busy={busy}>
        {busy && (
          <p className={s.status} role="status">
            正在查找…
          </p>
        )}
        {error && (
          <div className={s.status} role="alert">
            <p>{error}</p>
            <button onClick={() => void search(query)}>重试</button>
          </div>
        )}
        {visibleResult && !works.length && (
          <p className={s.status} role="status">
            暂未找到匹配作品
          </p>
        )}
        {works.map((work) => (
          <button
            key={work.id}
            className={s.card}
            onClick={() => {
              trackSearchSelection(work);
              onSelect(work);
            }}
          >
            <span className={s.thumb}>
              <ArtworkImage
                src={primaryImage(data, work.id)?.thumbnail.url}
                alt=""
                loading="lazy"
              />
            </span>
            <span className={s.copy}>
              <strong>{work.title}</strong>
              <small>{artistLabel(data, work)}</small>
              <small>
                {workVenues(data, work.id)
                  .map((venue) => venue.name)
                  .join(" · ") || "收藏地点未详"}
              </small>
            </span>
            <Icon name="chevron" size={14} />
          </button>
        ))}
      </div>
    </section>
  );
}
