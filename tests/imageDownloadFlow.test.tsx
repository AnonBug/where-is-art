// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import catalog from "../public/catalog.json";
import { atlasSchema, primaryImage } from "../src/domain/atlas";
import { artworkDownload } from "../src/domain/artworkDownload";
import { ArtworkDownload } from "../src/features/artworks/ArtworkDownload";
import { downloadImage } from "../src/infrastructure/downloadImage";

const data = atlasSchema.parse(catalog);
const work = data.artworks.find((work) => work.id === "mona")!;
// This suite exercises saving mechanics with an explicitly cleared fixture.
const image = {
  ...primaryImage(data, work.id)!,
  publicationStatus: "cleared" as const,
};
const href = "https://assets.halfbvg.com/where-is-art/test/detail.jpg";
const filename = "蒙娜丽莎-列奥纳多·达·芬奇.jpg";
const fetchImage = vi.fn();
const createObjectURL = vi.fn(() => "blob:http://localhost/download");
const revokeObjectURL = vi.fn();
let saved: { href: string; filename: string; connected: boolean }[];
const response = () => ({
  ok: true,
  blob: async () => new Blob(["image bytes"], { type: "image/jpeg" }),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  saved = [];
  vi.stubGlobal("fetch", fetchImage.mockResolvedValue(response()));
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({
      href: this.href,
      filename: this.download,
      connected: this.isConnected,
    });
  });
});
afterEach(() => {
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("saves a cross-origin detail.jpg through a local blob with the artwork and artist name", async () => {
  const signal = new AbortController().signal;
  await downloadImage({ href, filename }, signal);
  expect(fetchImage).toHaveBeenCalledWith(href, {
    signal,
    credentials: "omit",
  });
  expect(saved).toEqual([
    { href: "blob:http://localhost/download", filename, connected: true },
  ]);
  expect(document.querySelector("a[download]")).toBeNull();
  expect(revokeObjectURL).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(revokeObjectURL).toHaveBeenCalledWith(
    "blob:http://localhost/download",
  );
});

it.each([
  { ok: false, status: 404 },
  { ok: true, blob: async () => new Blob(["error"], { type: "text/html" }) },
  { ok: true, blob: async () => new Blob([], { type: "image/jpeg" }) },
])("does not save an error response as an image", async (reply) => {
  fetchImage.mockResolvedValue(reply);
  await expect(
    downloadImage({ href, filename }, new AbortController().signal),
  ).rejects.toThrow();
  expect(saved).toEqual([]);
  expect(createObjectURL).not.toHaveBeenCalled();
});

it("intercepts navigation, prevents duplicate downloads, and lets the user retry a failed request", async () => {
  let reject!: (error: Error) => void;
  fetchImage.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  render(
    <ArtworkDownload work={work} artist="列奥纳多·达·芬奇" image={image} />,
  );
  const link = screen.getByRole("link", { name: /^下载图片/ });
  await act(async () => {
    expect(fireEvent.click(link)).toBe(false);
    fireEvent.click(link);
  });
  expect(fetchImage).toHaveBeenCalledTimes(1);
  expect(link.getAttribute("aria-busy")).toBe("true");
  expect(screen.getByRole("status").textContent).toBe("正在准备下载…");
  await act(async () => {
    reject(new TypeError("Network failure"));
  });
  expect(screen.getByRole("status").textContent).toContain("下载失败");
  expect(saved).toEqual([]);
  await act(async () => {
    fireEvent.click(link);
  });
  expect(saved[0].filename).toBe(filename);
  expect(screen.queryByRole("status")).toBeNull();
});

it("cancels an in-flight download when the artwork view closes", async () => {
  let resolve!: (value: ReturnType<typeof response>) => void;
  fetchImage.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { unmount } = render(
    <ArtworkDownload work={work} artist="列奥纳多·达·芬奇" image={image} />,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("link", { name: /^下载图片/ }));
  });
  const signal = fetchImage.mock.calls[0][1].signal as AbortSignal;
  unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => {
    resolve(response());
  });
  expect(saved).toEqual([]);
});

it("keeps detail and preview labels, multiple artists, and safe filename characters", () => {
  const detail = { ...image, role: "detail" as const, label: "局部 1" };
  expect(artworkDownload(work, detail, "画家甲、画家乙")?.filename).toBe(
    "蒙娜丽莎-画家甲、画家乙-局部 1.jpg",
  );
  expect(
    artworkDownload({ ...work, title: '画作:一/二?"' }, image, "画家\\甲")
      ?.filename,
  ).toBe("画作-一-二---画家-甲.jpg");
  expect(artworkDownload(work, image, "")?.filename).toBe(
    "蒙娜丽莎-作者待核实.jpg",
  );
});
