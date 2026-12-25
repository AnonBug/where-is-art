import { useLayoutEffect, useRef, useState } from "react";
import { assetUrl } from "../../domain/atlas";
import { IconButton } from "../../shared/ui";
import { miniApp } from "./config";
import { WeChatIcon } from "./MiniAppEntry";
import s from "./MiniAppDialog.module.scss";

async function copyName(input: HTMLInputElement) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(miniApp.name);
      return true;
    }
  } catch {
    // Older WebViews and permission policies can reject the async API.
  }
  try {
    input.focus({ preventScroll: true });
    input.select();
    input.setSelectionRange(0, input.value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

interface Props {
  compact: boolean;
  coverAvailable: boolean;
  onShow: () => boolean;
  onClose: () => void;
  onCodeShown: () => void;
  onCopy: (success: boolean) => void;
}

export default function MiniAppDialog({
  compact,
  coverAvailable,
  onShow,
  onClose,
  onCodeShown,
  onCopy,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef(false);
  const codeShown = useRef(false);
  const [result, setResult] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [codeFailed, setCodeFailed] = useState(false);
  const [code, setCode] = useState<HTMLImageElement>();
  const showCode = !compact && miniApp.qrCodeUrl && !codeFailed;

  useLayoutEffect(() => {
    const el = dialog.current!;
    if (!shown.current && !onShow()) return;
    shown.current = true;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => el.close?.();
  }, []);

  useLayoutEffect(() => {
    if (!showCode || !code || codeShown.current) return;
    // A completed request in a background tab is not an impression.
    const report = () => {
      if (document.hidden || codeShown.current || !code.isConnected) return;
      codeShown.current = true;
      onCodeShown();
    };
    report();
    if (codeShown.current) return;
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, [showCode, code, onCodeShown]);

  async function copy() {
    if (!input.current || busy) return;
    setBusy(true);
    const success = await copyName(input.current);
    onCopy(success);
    setBusy(false);
    setResult(success);
  }

  return (
    <dialog
      ref={dialog}
      className={showCode ? `${s.dialog} ${s.scanMode}` : s.dialog}
      aria-labelledby="miniapp-title"
      aria-modal="true"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={s.sheet}>
        {coverAvailable && !coverFailed && (
          <img
            className={s.cover}
            src={assetUrl(miniApp.cover.src)}
            alt={miniApp.cover.alt}
            onError={() => setCoverFailed(true)}
          />
        )}
        <IconButton
          icon="close"
          label={miniApp.close}
          className={s.close}
          onClick={onClose}
        />
        <div className={s.body}>
          <h2 id="miniapp-title">{miniApp.title}</h2>
          {!showCode && <p className={s.subtitle}>{miniApp.subtitle}</p>}
          <p className={s.note}>{miniApp.note}</p>
          {showCode && (
            <figure className={s.code}>
              <img
                src={miniApp.qrCodeUrl}
                width="215"
                height="215"
                alt={miniApp.name + "小程序码"}
                onLoad={(event) => {
                  if (event.currentTarget.naturalWidth)
                    setCode(event.currentTarget);
                }}
                onError={() => setCodeFailed(true)}
              />
              <figcaption>
                <WeChatIcon />
                {miniApp.scan}
              </figcaption>
            </figure>
          )}
          <div className={s.actions}>
            <div className={s.name}>
              {!showCode && <WeChatIcon />}
              <input
                ref={input}
                aria-label="小程序名称"
                value={miniApp.name}
                readOnly
                onClick={(event) => event.currentTarget.select()}
              />
            </div>
            <button
              className={s.primary}
              onClick={copy}
              disabled={busy}
              aria-label={miniApp.copy}
            >
              {showCode ? miniApp.copyShort : miniApp.copy}
            </button>
          </div>
          <p role="status" className={s.status}>
            {result !== undefined &&
              (result ? miniApp.success : miniApp.failure)}
          </p>
          <button className={s.resume} onClick={onClose}>
            {miniApp.resume}
          </button>
        </div>
      </div>
    </dialog>
  );
}
