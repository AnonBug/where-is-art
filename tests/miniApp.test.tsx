// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createVisit, referral } from "../src/features/miniapp/visit";
import { miniApp } from "../src/features/miniapp/config";
import MiniAppDialog from "../src/features/miniapp/MiniAppDialog";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  miniApp.autoEnabled = true;
});

it("counts unique works across refreshes, without turning reloads into revisits", () => {
  const first = createVisit();
  first.view("mona");
  first.view("mona");
  const reload = createVisit();
  expect(reload.reason()).toBeUndefined();
  reload.view("anne");
  expect(reload.reason()).toBe("artwork_count");
  miniApp.autoEnabled = false;
  expect(reload.reason()).toBeUndefined();
  miniApp.autoEnabled = true;
  reload.show();
  expect(createVisit().reason()).toBeUndefined();
  sessionStorage.clear();
  const next = createVisit();
  expect(next.reason()).toBeUndefined();
  next.view("mona");
  expect(next.reason()).toBe("return_visit");
});

it("requires zoom and 30 visible seconds, ignoring background time", () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const visit = createVisit();
  visit.view("mona");
  vi.advanceTimersByTime(15000);
  hidden.mockReturnValue(true);
  visit.visibility();
  vi.advanceTimersByTime(90000);
  hidden.mockReturnValue(false);
  visit.visibility();
  vi.advanceTimersByTime(14999);
  expect(visit.stats().seconds).toBe(29);
  visit.zoom();
  expect(visit.reason()).toBeUndefined();
  vi.advanceTimersByTime(1);
  expect(visit.reason()).toBe("active_zoom");
});

it("does not prompt for a single artwork on time alone", () => {
  vi.useFakeTimers();
  const visit = createVisit();
  visit.view("mona");
  vi.advanceTimersByTime(60000);
  expect(visit.reason()).toBeUndefined();
});

it.each([7, 30])(
  "suppresses for %i days even if closed after copying",
  (days) => {
    vi.useFakeTimers();
    const visit = createVisit();
    visit.show();
    if (days === 30) visit.suppress(miniApp.copyDays);
    visit.suppress(miniApp.dismissDays);
    sessionStorage.clear();
    const next = createVisit();
    next.view("anne");
    vi.setSystemTime(Date.now() + days * 86400000 - 1);
    expect(next.reason()).toBeUndefined();
    vi.setSystemTime(Date.now() + 1);
    expect(next.reason()).toBe("return_visit");
  },
);

it("does not interrupt a visitor when storage access is blocked", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("denied");
  });
  const visit = createVisit();
  ["mona", "anne", "supper"].forEach(visit.view);
  expect(visit.reason()).toBeUndefined();
  expect(() => visit.suppress(30)).not.toThrow();
});

it.each([
  ["https://www.ruanyifeng.com/blog/weekly.html", "ruanyifeng"],
  ["https://github.com/ruanyf/weekly/issues/15289?secret=1", "github_weekly"],
  ["https://github.com/ruanyf/weekly-other", "other"],
  ["https://github.com/", "other"],
  ["https://mp.weixin.qq.com/s/secret", "wechat"],
  ["https://ruanyifeng.com.example.org/", "other"],
  ["", "unknown"],
  ["invalid", "unknown"],
  [location.href, "unknown"],
])(
  "classifies %s without leaking arbitrary paths or queries",
  (url, source) => {
    const result = referral(url);
    expect(result.source).toBe(source);
    expect(result.referrer).toBe(
      source === "unknown" ? "" : new URL(url).origin,
    );
  },
);

it("reports a configured desktop code only once after loading and never on mobile or error", () => {
  const props = {
    compact: false,
    coverAvailable: false,
    onClose: vi.fn(),
    onCopy: vi.fn(),
    onCodeShown: vi.fn(),
    onShow: () => true,
  };
  const { rerender } = render(<MiniAppDialog {...props} compact />);
  expect(screen.queryByAltText(/小程序码/)).toBeNull();
  expect(screen.queryByText(miniApp.scan)).toBeNull();
  expect(screen.getByRole("button", { name: miniApp.copy })).toBeTruthy();
  rerender(<MiniAppDialog {...props} />);
  const code = screen.getByAltText(/小程序码/);
  expect(code.getAttribute("src")).toBe(miniApp.qrCodeUrl);
  expect(screen.getByText(miniApp.scan)).toBeTruthy();
  expect(props.onCodeShown).not.toHaveBeenCalled();
  Object.defineProperty(code, "naturalWidth", { value: 430 });
  fireEvent.load(code);
  fireEvent.load(code);
  expect(props.onCodeShown).toHaveBeenCalledTimes(1);
  fireEvent.error(code);
  expect(screen.queryByAltText(/小程序码/)).toBeNull();
  expect(screen.queryByText(miniApp.scan)).toBeNull();
  expect(screen.getByRole("button", { name: miniApp.copy })).toBeTruthy();
  expect(screen.getByDisplayValue(miniApp.name)).toBeTruthy();
  expect(props.onCodeShown).toHaveBeenCalledTimes(1);
});
