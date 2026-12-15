// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import catalog from "../public/catalog.json";
import { atlasSchema, scopeWorks, scopeLabel } from "../src/domain/atlas";
import { artistRegion, type ArtistRegion } from "../src/domain/artistRegions";
import { Catalog } from "../src/features/catalog/Catalog";
import { useSession } from "../src/application/session";

const original = atlasSchema.parse(catalog);
const authors = [
  {
    id: "cn",
    name: "郎世宁",
    category: "china",
    countryLabel: "意大利；清宫画家",
    periodId: "qing",
  },
  {
    id: "west",
    name: "库尔贝",
    category: "foreign",
    directoryRegion: "western",
    countryLabel: "法国",
    periodId: "realism",
  },
  {
    id: "ru",
    name: "列宾",
    category: "foreign",
    directoryRegion: "russia",
    countryLabel: "俄国；生于今乌克兰",
    periodId: "realism",
  },
  {
    id: "jp",
    name: "北斋",
    category: "foreign",
    countryLabel: "日本",
    periodId: "ukiyo-e",
  },
  {
    id: "su",
    name: "苏丁",
    category: "foreign",
    countryLabel: "法国；生于今白俄罗斯",
    periodId: "realism",
  },
];
const data = atlasSchema.parse({
  ...original,
  artists: authors.map((a) => ({ ...a, lifeLabel: "" })),
  periods: ["qing", "realism", "ukiyo-e"].map((id) => ({
    id,
    name: id,
    dateLabel: "",
    category: id === "qing" ? "china" : "foreign",
  })),
  artworks: authors.map((a) => ({
    ...original.artworks[0],
    id: a.id + "-work",
    title: a.name,
    artistIds: [a.id],
  })),
  images: [],
  holdings: [],
  topics: [],
});
afterEach(cleanup);
it("preserves the new region through schema parsing and partitions shared movements and old catalogues", () => {
  expect(data.artists.find((a) => a.id === "ru")?.directoryRegion).toBe(
    "russia",
  );
  expect(data.artists.map(artistRegion)).toEqual([
    "china",
    "western",
    "russia",
    "japan",
    "western",
  ]);
  expect(
    artistRegion({ category: "foreign", countryLabel: "苏联·哈萨克斯坦" }),
  ).toBe("russia");
  expect(
    artistRegion({
      category: "foreign",
      countryLabel: "俄国",
      directoryRegion: "western",
    }),
  ).toBe("western");
  const results = ["china", "western", "japan", "russia"].flatMap((id) =>
    scopeWorks(data, `category:${id}`),
  );
  expect(new Set(results.map((w) => w.id)).size).toBe(data.artworks.length);
  expect(results).toHaveLength(data.artworks.length);
  expect(scopeWorks(data, "category:foreign")).toEqual(
    scopeWorks(data, "category:western"),
  );
  expect(scopeWorks(data, "category:russia").map((w) => w.id)).toEqual([
    "ru-work",
  ]);
  expect(scopeLabel(data, "category:japan")).toBe("日本名画");
});
it.each(["western", "japan", "russia", "china"] as ArtistRegion[])(
  "shows only the artists for %s, with all four tabs available",
  (region) => {
    useSession.setState({ tab: region, expanded: {}, scroll: {} });
    render(
      <Catalog
        data={data}
        scope={`category:${region}`}
        topicId={null}
        compact
        onTab={vi.fn()}
        onArtist={vi.fn()}
        onTopic={vi.fn()}
        onBack={vi.fn()}
        onMap={vi.fn()}
        onWork={vi.fn()}
      />,
    );
    for (const name of ["中国", "欧美", "日本", "俄罗斯（前苏联）"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
    const period =
      region === "japan" ? "ukiyo-e" : region === "china" ? "qing" : "realism";
    const folder = screen.getByRole("button", {
      name: new RegExp("^" + period),
    });
    expect(folder.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(folder);
    for (const author of data.artists)
      expect(
        Boolean(
          screen.queryByRole("button", { name: new RegExp(author.name) }),
        ),
      ).toBe(artistRegion(author) === region);
  },
);
