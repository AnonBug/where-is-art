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
import { atlasSchema, primaryImage, scopeWorks } from "../src/domain/atlas";
import { ArtworkFeed } from "../src/features/catalog/ArtworkFeed";
import { useSession } from "../src/application/session";

const data = atlasSchema.parse(catalog);
const works = scopeWorks(data, "artist:monet");
beforeEach(() => useSession.setState({ scroll: {}, feedLimits: {} }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function mount(onSelect = vi.fn()) {
  return render(
    <ArtworkFeed
      data={data}
      works={works}
      scope="artist:monet"
      onSelect={onSelect}
    />,
  );
}
it("renders a bounded first page and restores loaded cards and scroll position after viewing a work", () => {
  const onSelect = vi.fn();
  const view = mount(onSelect);
  expect(screen.getAllByRole("button")).toHaveLength(37);
  fireEvent.click(screen.getByRole("button", { name: "加载更多作品" }));
  expect(screen.getAllByRole("button")).toHaveLength(73);
  const card = screen.getAllByRole("button")[48];
  fireEvent.click(card);
  expect(onSelect).toHaveBeenCalledWith(works[48]);
  screen.getByLabelText("作品列表").scrollTop = 900;
  view.unmount();
  mount();
  expect(screen.getAllByRole("button")).toHaveLength(73);
  expect(screen.getByLabelText("作品列表").scrollTop).toBe(900);
});
it("loads the next page near the end of the feed without requesting artwork details", () => {
  let observeCallback!: IntersectionObserverCallback;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        observeCallback = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const view = mount();
  act(() =>
    observeCallback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
  expect(screen.getAllByRole("button")).toHaveLength(73);
  expect(fetcher).not.toHaveBeenCalled();
  view.unmount();
  expect(disconnect).toHaveBeenCalled();
});
it("preserves whole/reference image selection and keeps records with no displayable image reachable", () => {
  const work = works[0];
  const primary = primaryImage(data, work.id)!;
  const onSelect = vi.fn();
  const images = [
    {
      ...primary,
      role: "detail" as const,
      thumbnail: { ...primary.thumbnail, url: "wrong-detail.jpg" },
    },
    primary,
  ];
  const view = render(
    <ArtworkFeed
      data={{ ...data, images }}
      works={[work]}
      scope="one"
      onSelect={onSelect}
    />,
  );
  expect(
    screen.getAllByRole("button")[0].querySelector("img")?.src,
  ).not.toContain("wrong-detail");
  view.rerender(
    <ArtworkFeed
      data={{ ...data, images: [] }}
      works={[work]}
      scope="one"
      onSelect={onSelect}
    />,
  );
  expect(screen.getByRole("img", { name: "图片暂不可用" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button"));
  expect(onSelect).toHaveBeenCalledWith(work);
});
