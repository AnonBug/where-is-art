import { Icon } from "../../shared/ui";
import { miniApp } from "./config";
import s from "./MiniAppEntry.module.scss";

export function WeChatIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M15.96 8.1C15.45 4.93 12.12 2.5 8.1 2.5 3.7 2.5.2 5.42.2 9.03c0 2.04 1.15 3.86 2.94 5.06l-.8 2.56 2.98-1.44c.88.25 1.81.38 2.78.38h.73a6 6 0 0 1-.1-1.08c0-3.35 3.17-6.13 7.23-6.41ZM4.44 7.06a1.06 1.06 0 1 0 2.12 0 1.06 1.06 0 1 0-2.12 0Zm5.29 0a1.06 1.06 0 1 0 2.12 0 1.06 1.06 0 1 0-2.12 0Z"
      />
      <path
        fillRule="evenodd"
        d="M16.73 9.04c-3.9 0-7.04 2.48-7.04 5.54s3.14 5.55 7.04 5.55c.84 0 1.66-.12 2.42-.33l2.57 1.35-.7-2.25c1.67-1.02 2.74-2.57 2.74-4.32 0-3.06-3.15-5.54-7.03-5.54Zm-3.23 3.8a.92.92 0 1 0 1.84 0 .92.92 0 1 0-1.84 0Zm4.6 0a.92.92 0 1 0 1.84 0 .92.92 0 1 0-1.84 0Z"
      />
    </svg>
  );
}

export function MiniAppEntry({ onClick }: { onClick: () => void }) {
  return (
    <button className={s.entry} onClick={onClick} aria-haspopup="dialog">
      <WeChatIcon />
      {miniApp.entry}
      <Icon name="chevron" size={15} />
    </button>
  );
}
