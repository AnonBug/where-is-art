import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { browsableCatalog, type CatalogIndex } from "../domain/atlas";
import { loadCatalog } from "./contentDelivery";
let cached: CatalogIndex | undefined;
let pending: Promise<CatalogIndex> | undefined;
const noSubscription = () => () => {};
const noSnapshot = () => "local";
async function load() {
  if (cached) return cached;
  if (!pending)
    pending = loadCatalog()
      .then((data) => {
        cached = data;
        return data;
      })
      .finally(() => {
        pending = undefined;
      });
  return pending;
}
export function useContent() {
  const [data, setData] = useState<CatalogIndex | undefined>(cached);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const policy = data?.media?.policy;
  const policyState = useSyncExternalStore(
    policy?.subscribe ?? noSubscription,
    policy?.snapshot ?? noSnapshot,
  );
  useEffect(() => policy?.retain(), [policy]);
  useEffect(() => {
    let active = true;
    setError("");
    load()
      .then((value) => {
        if (active) setData(value);
      })
      .catch(() => {
        if (active) setError("暂时未能读取画作资料，请重试。");
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const visible = useMemo(
    () => data && browsableCatalog(data.media?.index() ?? data),
    [data, policyState],
  );
  return { data: visible, error, retry: () => setAttempt((n) => n + 1) };
}
