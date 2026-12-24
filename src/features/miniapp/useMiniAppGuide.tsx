import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  trackMiniApp,
  type MiniAppEvent,
} from "../../infrastructure/analytics";
import { miniApp } from "./config";
import { createVisit, referral } from "./visit";

const MiniAppDialog = lazy(() => import("./MiniAppDialog"));
type Visit = ReturnType<typeof createVisit>;
type Reason = NonNullable<ReturnType<Visit["reason"]>> | "entry";

interface GuideContext {
  page: string;
  routeKey: string;
  workId?: string;
  compact: boolean;
  blocked: boolean;
  coverAvailable: () => boolean;
}

export function useMiniAppGuide({
  page,
  routeKey,
  workId,
  compact,
  blocked,
  coverAvailable,
}: GuideContext) {
  const visit = useRef<Visit | null>(null);
  const previousPage = useRef(page);
  const [popup, setPopup] = useState<{ reason: Reason; key: string }>();
  useEffect(() => {
    const current = (visit.current ??= createVisit());
    document.addEventListener("visibilitychange", current.visibility);
    return () =>
      document.removeEventListener("visibilitychange", current.visibility);
  }, []);
  const onZoomIn = useCallback(() => visit.current?.zoom(), []);

  useEffect(() => {
    if (workId) visit.current?.view(workId);
  }, [workId]);

  useEffect(() => {
    const from = previousPage.current;
    previousPage.current = page;
    // Only prompt at a transition back to a feed, never from a timer, an
    // information overlay, a search result or a gesture in the viewer.
    if (
      blocked ||
      !["viewer", "detail", "map"].includes(from) ||
      !["catalog", "topics", "works"].includes(page)
    )
      return;
    const reason = visit.current?.reason();
    if (reason) setPopup({ reason, key: routeKey });
  }, [page, routeKey, blocked]);

  function track(event: MiniAppEvent, reason: Reason) {
    trackMiniApp(event, {
      ...referral(document.referrer),
      device: /MicroMessenger/i.test(navigator.userAgent)
        ? "wechat"
        : compact
          ? "mobile"
          : "pc",
      trigger: reason === "entry" ? "manual" : "auto",
      reason,
      ...visit.current?.stats(),
      page,
    });
  }
  function open() {
    track("miniapp_entry_click", "entry");
    setPopup({ reason: "entry", key: routeKey });
  }
  function close() {
    if (!popup) return;
    visit.current?.suppress(miniApp.dismissDays);
    track("miniapp_popup_close", popup.reason);
    setPopup(undefined);
  }
  const interrupted = popup && (popup.key !== routeKey || blocked);
  useEffect(() => {
    if (interrupted) setPopup(undefined);
  }, [interrupted]);

  return {
    open,
    onZoomIn,
    dialog: popup && !interrupted && (
      <Suspense fallback={null}>
        <MiniAppDialog
          compact={compact}
          coverAvailable={coverAvailable()}
          onClose={close}
          onShow={() => {
            if (popup.reason !== "entry" && !visit.current?.reason()) {
              setPopup(undefined);
              return false;
            }
            visit.current?.show();
            track("miniapp_popup_show", popup.reason);
            return true;
          }}
          onCodeShown={() => track("miniapp_qrcode_show", popup.reason)}
          onCopy={(success) => {
            if (success) visit.current?.suppress(miniApp.copyDays);
            track(
              success ? "miniapp_copy_success" : "miniapp_copy_fail",
              popup.reason,
            );
          }}
        />
      </Suspense>
    ),
  };
}
