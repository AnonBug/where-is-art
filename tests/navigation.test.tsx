// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import catalog from "../public/catalog.json";
import { atlasSchema, scopeWorks, type Artwork } from "../src/domain/atlas";
import { useSession } from "../src/application/session";
import { ArtworkFavorite } from "../src/features/artworks/ArtworkFavorite";
import { FAVORITES_KEY } from "../src/lib/favorites";
import { AtlasApp } from "../src/app/AtlasApp";

const device = vi.hoisted(() => ({ compact: false }));
const data = atlasSchema.parse(catalog);
vi.mock("../src/infrastructure/useContent", () => ({
  useContent: () => ({ data, error: "", retry: vi.fn() }),
}));
vi.mock("../src/infrastructure/useArtworkContent", () => ({
  useArtworkContent: (_index: unknown, id: string | undefined) => {
    const work = data.artworks.find((item) => item.id === id);
    return {
      data: work
        ? {
            work,
            images: data.images.filter((image) => image.artworkId === id),
          }
        : undefined,
      error: "",
      loading: false,
      retry: vi.fn(),
    };
  },
}));
vi.mock("../src/platform/usePlatform", () => ({
  useCompact: () => device.compact,
}));
vi.mock("../src/features/map/AtlasMap", () => ({
  default: ({
    works,
    onWork,
    onVenue,
    onVenueCollapse,
    onOverview,
    expandedVenue,
    onCanvasInteraction,
  }: {
    works: Artwork[];
    onWork: (id: string) => void;
    onVenue: (id: string) => void;
    onVenueCollapse: () => void;
    onOverview: () => void;
    expandedVenue?: string;
    onCanvasInteraction?: () => void;
  }) => (
    <div aria-label="测试地图">
      <canvas
        aria-label="测试地图画布"
        onPointerDownCapture={onCanvasInteraction}
        onWheelCapture={onCanvasInteraction}
      />
      <span>地图作品数：{works.length}</span>
      <button onClick={() => onWork(works[0].id)}>地图缩略图</button>
      {works[1] && (
        <button onClick={() => onWork(works[1].id)}>另一幅地图画作</button>
      )}
      <button onClick={() => onVenue("palace-beijing")}>地图博物馆</button>
      <button onClick={() => onVenue("shanghai-museum")}>另一座博物馆</button>
      <button onClick={onVenueCollapse}>缩小至区域地图</button>
      <button onClick={onOverview}>地图整体分布</button>
      <output data-testid="expanded-venue">{expandedVenue}</output>
    </div>
  ),
}));
vi.mock("../src/features/viewer/ArtworkViewer", () => ({
  default: ({
    work,
    favorite,
    onToggleFavorite,
    infoOpen,
    onInfo,
    onBack,
    onCanvasInteraction,
  }: {
    work: Artwork;
    favorite: boolean;
    onToggleFavorite: () => void;
    infoOpen: boolean;
    onInfo: () => void;
    onBack: () => void;
    onCanvasInteraction?: () => void;
  }) => (
    <div data-info-open={infoOpen} aria-label="测试看画器" data-testid="viewer">
      <canvas
        aria-label="测试画作画布"
        onPointerDownCapture={onCanvasInteraction}
        onWheelCapture={onCanvasInteraction}
      />
      <ArtworkFavorite
        title={work.title}
        favorite={favorite}
        onToggle={onToggleFavorite}
        iconOnly
      />
      <button onClick={onInfo}>查看作品信息</button>
      <button onClick={onBack}>退出看画</button>
    </div>
  ),
}));
function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="route">
        {location.pathname}
        {location.search}
      </output>
      <button onClick={() => navigate(-1)}>浏览器后退</button>
    </>
  );
}
function mount(
  path:
    | string
    | {
        pathname: string;
        search: string;
        state: Record<string, unknown>;
      } = "/catalog/china?scope=category:china",
) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AtlasApp />
      <NavigationProbe />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  localStorage.clear();
  useSession.setState({
    tab: "china",
    topicId: null,
    collapsed: false,
    expanded: { china: ["ming"], western: ["renaissance"] },
    scroll: {},
    feedLimits: {},
    cameras: {},
    imageViews: {},
  });
  device.compact = false;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("navigation contracts", () => {
  it.each([false, true])(
    "opens the homepage with foreign artists and their artwork feed without mounting the map (compact=%s)",
    async (compact) => {
      device.compact = compact;
      mount("/");
      await waitFor(() =>
        expect(screen.getByTestId("route").textContent).toBe(
          "/catalog/western?scope=category:western",
        ),
      );
      expect(screen.getByLabelText("作品列表")).toBeTruthy();
      expect(screen.getByRole("heading", { name: "欧美名画" })).toBeTruthy();
      expect(screen.queryByLabelText("测试地图")).toBeNull();
      expect(
        screen.getByRole("button", { name: "查看当前作品地图" }),
      ).toBeTruthy();
      if (compact) {
        await userEvent.click(screen.getByRole("button", { name: "打开目录" }));
        expect(screen.getByRole("dialog", { name: "浏览目录" })).toBeTruthy();
        expect(
          screen
            .getByRole("button", { name: "欧美" })
            .getAttribute("aria-current"),
        ).toBe("page");
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByRole("dialog", { name: "浏览目录" })).toBeNull();
        expect(screen.queryByLabelText("测试地图")).toBeNull();
      } else {
        expect(
          screen
            .getByRole("button", { name: "欧美" })
            .getAttribute("aria-current"),
        ).toBe("page");
      }
    },
  );
  it("preserves old links to the merged Chicago portrait, including the viewer and selected image", async () => {
    mount(
      "/artworks/rembrandt-rrp-58/view/info?scope=artist:rembrandt&asset=rembrandt-rrp-58-whole",
    );
    await waitFor(() =>
      expect(screen.getByTestId("route").textContent).toBe(
        "/artworks/rembrandt-gold-chain/view/info?scope=artist%3Arembrandt&asset=rembrandt-gold-chain-whole",
      ),
    );
    const panel = await screen.findByRole("dialog", { name: "作品信息" });
    expect(within(panel).queryByRole("img")).toBeNull();
    expect(
      within(panel).getByRole("heading", { name: "戴金链的老人" }),
    ).toBeTruthy();
  });
  it.each([false, true])(
    "clears museum expansion without remounting the map and keeps it collapsed after viewing a work (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount(
        "/map?scope=artist:tang-yin&venue=palace-beijing&artwork=tang-yin-02",
      );
      const canvas = await screen.findByLabelText("测试地图画布");
      await user.click(screen.getByRole("button", { name: "缩小至区域地图" }));
      expect(screen.getByLabelText("测试地图画布")).toBe(canvas);
      expect(screen.getByTestId("expanded-venue").textContent).toBe("");
      expect(screen.getByTestId("route").textContent).toBe(
        "/map?scope=artist%3Atang-yin&artwork=tang-yin-02",
      );
      await user.click(screen.getByRole("button", { name: "地图缩略图" }));
      await user.click(
        await screen.findByRole("button", {
          name: compact ? "退出看画" : "关闭详情",
        }),
      );
      expect(await screen.findByLabelText("测试地图")).toBeTruthy();
      expect(screen.getByTestId("expanded-venue").textContent).toBe("");
      expect(screen.getByTestId("route").textContent).not.toContain("venue=");
    },
  );
  it.each([false, true])(
    "dismisses painting information on the first pointer down without consuming the gesture or adding a Back step (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount(
        "/artworks/tang-yin-02/view?scope=artist:tang-yin&asset=tang-yin-02-whole",
      );
      const canvas = await screen.findByLabelText("测试画作画布");
      await user.click(screen.getByRole("button", { name: "查看作品信息" }));
      const info = screen.getByRole("dialog", { name: "作品信息" });
      fireEvent.pointerDown(
        within(info).getByRole("heading", { name: "事茗图卷" }),
      );
      fireEvent.wheel(info, { deltaY: 100 });
      expect(screen.getByRole("dialog", { name: "作品信息" })).toBe(info);
      const press = createEvent.pointerDown(canvas, {
        bubbles: true,
        cancelable: true,
        pointerType: compact ? "touch" : "mouse",
      });
      fireEvent(canvas, press);
      expect(press.defaultPrevented).toBe(false);
      expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
      expect(screen.getByLabelText("测试画作画布")).toBe(canvas);
      expect(screen.getByTestId("route").textContent).toContain(
        "asset=tang-yin-02-whole",
      );
      fireEvent.pointerMove(canvas, { clientX: 100, clientY: 100 });
      fireEvent.pointerUp(canvas);
      await user.click(screen.getByRole("button", { name: "退出看画" }));
      expect(screen.getByTestId("route").textContent).toContain("/works?");
    },
  );
  it.each([false, true])(
    "dismisses map information on pointer down while keeping its canvas and museum context (compact=%s)",
    async (compact) => {
      device.compact = compact;
      mount("/artworks/tang-yin-02?scope=artist:tang-yin&venue=palace-beijing");
      const canvas = await screen.findByLabelText("测试地图画布");
      fireEvent.pointerDown(canvas, {
        pointerType: compact ? "touch" : "mouse",
      });
      expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
      expect(screen.getByLabelText("测试地图画布")).toBe(canvas);
      expect(screen.getByTestId("route").textContent).toBe(
        "/map?scope=artist%3Atang-yin&venue=palace-beijing",
      );
    },
  );
  it.each([false, true])(
    "keeps the painting mounted under its information overlay without a second view action (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount(
        "/artworks/tang-yin-02/view?scope=artist:tang-yin&venue=palace-beijing&asset=tang-yin-02-whole",
      );
      const viewer = await screen.findByTestId("viewer");
      await user.click(screen.getByRole("button", { name: "查看作品信息" }));
      const info = screen.getByRole("dialog", { name: "作品信息" });
      expect(screen.getByTestId("viewer")).toBe(viewer);
      expect(viewer.hidden).toBe(false);
      expect(viewer.hasAttribute("inert")).toBe(false);
      expect(
        within(info).queryByRole("button", { name: /放大欣赏/ }),
      ).toBeNull();
      expect(within(info).queryByText("放大欣赏")).toBeNull();
      expect(screen.getByTestId("route").textContent).toContain(
        "asset=tang-yin-02-whole",
      );
      await user.click(screen.getByRole("button", { name: "关闭作品信息" }));
      expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
      expect(screen.getByTestId("viewer")).toBe(viewer);
      expect(viewer.hasAttribute("inert")).toBe(false);
      expect(screen.getByTestId("route").textContent).toContain(
        "venue=palace-beijing",
      );
      await user.click(screen.getByRole("button", { name: "查看作品信息" }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
    },
  );
  it("keeps the map behind compact artwork information with a working view action", async () => {
    device.compact = true;
    const user = userEvent.setup();
    mount("/artworks/tang-yin-02?scope=artist:tang-yin");
    expect(await screen.findByLabelText("测试地图")).toBeTruthy();
    const info = screen.getByRole("dialog", { name: "作品信息" });
    await user.click(
      within(info).getByRole("button", { name: "放大欣赏事茗图卷" }),
    );
    expect(await screen.findByTestId("viewer")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
  });
  it("closes a directly opened information overlay back to the same painting asset", async () => {
    const user = userEvent.setup();
    mount(
      "/artworks/tang-yin-02/view/info?scope=artist:tang-yin&venue=palace-beijing&asset=tang-yin-02-whole",
    );
    await screen.findByTestId("viewer");
    await user.click(screen.getByRole("button", { name: "关闭作品信息" }));
    expect(screen.getByTestId("route").textContent).toBe(
      "/artworks/tang-yin-02/view?scope=artist%3Atang-yin&venue=palace-beijing&asset=tang-yin-02-whole",
    );
  });
  it.each([false, true])(
    "opens museums on the map and restores their expansion after viewing a work (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount("/map?scope=artist:tang-yin");
      await user.click(
        await screen.findByRole("button", { name: "地图博物馆" }),
      );
      expect(screen.getByTestId("route").textContent).toContain("/map?");
      expect(screen.getByTestId("expanded-venue").textContent).toBe(
        "palace-beijing",
      );
      expect(screen.queryByRole("button", { name: "关闭详情" })).toBeNull();
      expect(screen.queryByRole("button", { name: "返回上一页" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "地图缩略图" }));
      await user.click(
        await screen.findByRole("button", {
          name: compact ? "退出看画" : "关闭详情",
        }),
      );
      expect(await screen.findByLabelText("测试地图")).toBeTruthy();
      expect(screen.getByTestId("expanded-venue").textContent).toBe(
        "palace-beijing",
      );
      await user.click(screen.getByRole("button", { name: "地图整体分布" }));
      expect(screen.getByTestId("expanded-venue").textContent).toBe("");
    },
  );
  it("redirects old museum list links to the expanded map", async () => {
    mount("/venues/palace-beijing?scope=artist:tang-yin");
    await waitFor(() =>
      expect(screen.getByTestId("route").textContent).toBe(
        "/map?scope=artist%3Atang-yin&venue=palace-beijing",
      ),
    );
    expect(await screen.findByTestId("expanded-venue")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "关闭详情" })).toBeNull();
  });
  it.each([false, true])(
    "opens topic artworks directly in the viewer and restores the topic list (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount();
      if (compact)
        await user.click(screen.getByRole("button", { name: "打开目录" }));
      await user.click(screen.getByRole("button", { name: "欧美" }));
      expect(
        screen.getByText(
          `${scopeWorks(data, "category:western").length} 幅作品`,
        ),
      ).toBeTruthy();
      expect(screen.queryByLabelText("测试地图")).toBeNull();
      if (compact)
        await user.click(screen.getByRole("button", { name: "打开目录" }));
      await user.click(screen.getByRole("button", { name: "专题" }));
      await user.click(
        within(screen.getByLabelText("专题列表")).getByRole("button", {
          name: /达那厄/,
        }),
      );
      expect(screen.getByText("14 幅作品")).toBeTruthy();
      expect(screen.queryByLabelText("测试地图")).toBeNull();
      screen.getByLabelText("作品列表").scrollTop = 250;
      await user.click(
        screen.getByRole("button", { name: /达娜厄.*提香.*普拉多博物馆/ }),
      );
      expect(screen.getByTestId("route").textContent).toContain(
        "/artworks/titian-q14425553/view?scope=topic%3Adanae",
      );
      expect(screen.queryByRole("heading", { name: "作品信息" })).toBeNull();
      expect(await screen.findByLabelText("测试看画器")).toBeTruthy();
      expect(screen.queryByLabelText("测试地图")).toBeNull();
      await user.click(screen.getByRole("button", { name: "查看作品信息" }));
      expect(screen.getByTestId("route").textContent).toContain("/view/info");
      await user.click(screen.getByRole("button", { name: "浏览器后退" }));
      await waitFor(() =>
        expect(screen.getByTestId("route").textContent).toContain("/view?"),
      );
      await user.click(screen.getByRole("button", { name: "退出看画" }));
      expect(screen.queryByRole("heading", { name: "作品信息" })).toBeNull();
      expect(screen.getByTestId("route").textContent).toContain(
        "/topics/danae",
      );
      expect(screen.getByLabelText("作品列表").scrollTop).toBe(250);
    },
  );
  it("returns a shared topic viewer to its topic when no navigation history exists", async () => {
    mount("/artworks/titian-q124940185/view?scope=topic:danae");
    await userEvent.click(
      await screen.findByRole("button", { name: "退出看画" }),
    );
    expect(screen.getByTestId("route").textContent).toBe(
      "/topics/danae?scope=topic%3Adanae",
    );
    expect(screen.getByRole("heading", { name: "达那厄" })).toBeTruthy();
  });
  it.each([
    ["japan", "日本名画"],
    ["russia", "俄罗斯（前苏联）名画"],
  ])("opens the %s feed from a direct directory URL", async (region, label) => {
    mount(`/catalog/${region}`);
    expect(await screen.findByRole("heading", { name: label })).toBeTruthy();
    expect(useSession.getState().tab).toBe(region);
    expect(
      screen.getByText(
        `${scopeWorks(data, `category:${region}`).length} 幅作品`,
      ),
    ).toBeTruthy();
  });
  it("keeps legacy foreign links working with the western directory selected", async () => {
    mount("/catalog/foreign?scope=category:foreign");
    expect(
      await screen.findByRole("heading", { name: "欧美名画" }),
    ).toBeTruthy();
    expect(useSession.getState().tab).toBe("western");
  });
  it("opens a shared foreign artist map with the matching directory and period", async () => {
    mount("/map?scope=artist:monet");
    expect(await screen.findByText("地图作品数：2052")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "欧美" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("button", { name: /克洛德·莫奈/ })).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /^印象派/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: /^文艺复兴/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });
  it("keeps compact catalog, map and viewer as separate full-screen scenes", async () => {
    device.compact = true;
    const user = userEvent.setup();
    mount();
    expect(screen.queryByLabelText("测试地图")).toBeNull();
    expect(screen.getByLabelText("作品列表")).toBeTruthy();
    expect(screen.queryByLabelText("名画目录")).toBeNull();
    await user.click(screen.getByRole("button", { name: "打开目录" }));
    expect(screen.getByRole("dialog", { name: "浏览目录" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /唐寅\s*1470/ }));
    expect(screen.getByLabelText("作品列表")).toBeTruthy();
    expect(screen.queryByLabelText("测试地图")).toBeNull();
    await user.click(screen.getByRole("button", { name: "查看当前作品地图" }));
    expect(await screen.findByLabelText("测试地图")).toBeTruthy();
    expect(screen.queryByLabelText("名画目录")).toBeNull();
    await user.click(screen.getByRole("button", { name: "地图缩略图" }));
    expect(await screen.findByLabelText("测试看画器")).toBeTruthy();
    expect(screen.queryByLabelText("测试地图")).toBeNull();
    await user.click(screen.getByRole("button", { name: "退出看画" }));
    expect(await screen.findByLabelText("测试地图")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "返回画作列表" }));
    expect(screen.getByLabelText("作品列表")).toBeTruthy();
    expect(screen.queryByLabelText("测试地图")).toBeNull();
  });

  it.each(["返回画作列表", "浏览器后退"])(
    "returns to the directory with %s after opening multiple museums and paintings",
    async (returnButton) => {
      device.compact = true;
      const user = userEvent.setup();
      mount();
      await user.click(screen.getByRole("button", { name: "打开目录" }));
      await user.click(screen.getByRole("button", { name: /唐寅\s*1470/ }));
      await user.click(
        screen.getByRole("button", { name: "查看当前作品地图" }),
      );
      for (const [museum, artwork] of [
        ["地图博物馆", "地图缩略图"],
        ["另一座博物馆", "另一幅地图画作"],
      ]) {
        await user.click(await screen.findByRole("button", { name: museum }));
        await user.click(screen.getByRole("button", { name: artwork }));
        await user.click(
          await screen.findByRole("button", { name: "退出看画" }),
        );
        expect(await screen.findByLabelText("测试地图")).toBeTruthy();
      }
      expect(screen.getByTestId("route").textContent).toContain(
        "venue=shanghai-museum",
      );
      await user.click(screen.getByRole("button", { name: returnButton }));
      expect(screen.getByTestId("route").textContent).toBe(
        "/works?scope=artist%3Atang-yin",
      );
      expect(screen.getByLabelText("作品列表")).toBeTruthy();
    },
  );

  it.each(["关闭详情", "浏览器后退"])(
    "closes directly to the map with %s after switching paintings inside its information panel",
    async (returnButton) => {
      const user = userEvent.setup();
      mount("/map?scope=artist:tang-yin");
      await user.click(
        await screen.findByRole("button", { name: "地图缩略图" }),
      );
      await user.click(screen.getByRole("button", { name: "另一幅地图画作" }));
      await user.click(screen.getByRole("button", { name: returnButton }));
      expect(screen.getByTestId("route").textContent).toBe(
        "/map?scope=artist:tang-yin",
      );
      expect(screen.queryByRole("dialog", { name: "作品信息" })).toBeNull();
    },
  );

  it.each([
    ["artist:monet", "/works"],
    ["topic:landscape", "/topics/landscape"],
    ["favorites", "/catalog/favorites"],
  ])(
    "returns a shared %s map to its matching directory",
    async (scope, directory) => {
      device.compact = true;
      const user = userEvent.setup();
      mount(`/map?scope=${scope}&venue=palace-beijing`);
      await user.click(
        await screen.findByRole("button", { name: "返回画作列表" }),
      );
      expect(screen.getByTestId("route").textContent).toBe(
        `${directory}?scope=${encodeURIComponent(scope)}`,
      );
      expect(screen.getByLabelText("作品列表")).toBeTruthy();
      expect(screen.queryByLabelText("测试地图")).toBeNull();
    },
  );

  it("returns a topic map to its topic and then to the topic directory", async () => {
    device.compact = true;
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "打开目录" }));
    await user.click(screen.getByRole("button", { name: "专题" }));
    await user.click(screen.getByRole("button", { name: /达那厄/ }));
    await user.click(screen.getByRole("button", { name: "查看当前作品地图" }));
    await user.click(await screen.findByRole("button", { name: "地图博物馆" }));
    await user.click(screen.getByRole("button", { name: "返回画作列表" }));
    expect(screen.getByTestId("route").textContent).toContain("/topics/danae?");
    await user.click(screen.getByRole("button", { name: "全部专题" }));
    expect(screen.getByTestId("route").textContent).toContain(
      "/catalog/topics?",
    );
  });

  it("skips legacy map history when the directory button has a map parent", async () => {
    device.compact = true;
    const user = userEvent.setup();
    mount({
      pathname: "/map",
      search: "?scope=artist:titian&venue=uffizi",
      state: {
        depth: 4,
        from: "/map?scope=artist:titian&venue=masters-q866498",
      },
    });
    await user.click(
      await screen.findByRole("button", { name: "返回画作列表" }),
    );
    expect(screen.getByTestId("route").textContent).toBe(
      "/works?scope=artist%3Atitian",
    );
    expect(screen.getByLabelText("作品列表")).toBeTruthy();
  });
});

describe("local favorites journeys", () => {
  it.each([false, true])(
    "shares favorite state between painting information and viewer (compact=%s)",
    async (compact) => {
      device.compact = compact;
      const user = userEvent.setup();
      mount("/artworks/mona/view?scope=artist:leonardo");
      const viewer = await screen.findByTestId("viewer");
      await user.click(
        within(viewer).getByRole("button", { name: "收藏《蒙娜丽莎》" }),
      );
      expect(JSON.parse(localStorage.getItem(FAVORITES_KEY)!)).toEqual([
        "mona",
      ]);
      await user.click(screen.getByRole("button", { name: "查看作品信息" }));
      const info = screen.getByRole("dialog", { name: "作品信息" });
      const favorite = within(info).getByRole("button", {
        name: "取消收藏《蒙娜丽莎》",
      });
      expect(favorite.getAttribute("aria-pressed")).toBe("true");
      await user.click(favorite);
      expect(
        within(viewer)
          .getByRole("button", { name: "收藏《蒙娜丽莎》" })
          .getAttribute("aria-pressed"),
      ).toBe("false");
      expect(JSON.parse(localStorage.getItem(FAVORITES_KEY)!)).toEqual([]);
    },
  );

  it.each([false, true])(
    "opens a saved work from a direct favorites link and returns to the empty collection after removal (compact=%s)",
    async (compact) => {
      device.compact = compact;
      localStorage.setItem(FAVORITES_KEY, '["mona"]');
      const user = userEvent.setup();
      mount("/catalog/favorites");
      await user.click(
        await screen.findByRole("button", { name: /^蒙娜丽莎/ }),
      );
      expect(screen.getByTestId("route").textContent).toBe(
        "/artworks/mona/view?scope=favorites",
      );
      await user.click(
        await screen.findByRole("button", { name: "取消收藏《蒙娜丽莎》" }),
      );
      await user.click(screen.getByRole("button", { name: "退出看画" }));
      expect(screen.getByTestId("route").textContent).toBe(
        "/catalog/favorites",
      );
      expect(screen.getByText("还没有收藏画作")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^蒙娜丽莎/ })).toBeNull();
    },
  );
});
