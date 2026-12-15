export const ARTIST_REGIONS = [
  ["china", "中国"],
  ["western", "欧美"],
  ["japan", "日本"],
  ["russia", "俄罗斯（前苏联）"],
] as const;
export type ArtistRegion = (typeof ARTIST_REGIONS)[number][0];
export function isArtistRegion(value: string): value is ArtistRegion {
  return ARTIST_REGIONS.some(([id]) => id === value);
}
export function normalizeRegion(value: string) {
  return value === "foreign" ? "western" : value;
}
export function artistRegion(artist: {
  category: string;
  directoryRegion?: string;
  countryLabel?: string;
}): ArtistRegion {
  if (artist.category === "china") return "china";
  if (artist.directoryRegion && isArtistRegion(artist.directoryRegion))
    return artist.directoryRegion;
  // Old cached catalogues remain usable. A birthplace alone is not an affiliation.
  const country = (artist.countryLabel || "").trim();
  if (/^日本/.test(country)) return "japan";
  if (/^(俄国|俄罗斯|苏联)/.test(country)) return "russia";
  return "western";
}
export function regionLabel(value: string) {
  return (
    ARTIST_REGIONS.find(([id]) => id === normalizeRegion(value))?.[1] || "画家"
  );
}
