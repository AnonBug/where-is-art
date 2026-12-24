import { useLayoutEffect, useRef } from "react";
import type { ArtworkSummary } from "../../domain/atlas";

// CSS owns the responsive column widths. Stack the cards in the shortest
// column, keeping the original order in the DOM and for keyboard navigation.
export function useArtworkGrid(works: ArtworkSummary[], limit: number) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const cards = Array.from(element.children) as HTMLElement[];
    function layout() {
      if (!element?.clientWidth) return;
      const style = getComputedStyle(element);
      const columns = style.gridTemplateColumns.split(" ").length;
      const gap = parseFloat(style.rowGap);
      const step =
        (element.getBoundingClientRect().width + parseFloat(style.columnGap)) /
        columns;
      const bottoms = Array<number>(columns).fill(0);
      const heights = cards.map((card) => card.getBoundingClientRect().height);
      cards.forEach((card, i) => {
        // Treat nearly level columns as one row, reading left to right.
        const shortest = Math.min(...bottoms);
        const column = bottoms.findIndex((bottom) => bottom <= shortest + 8);
        const y = bottoms[column];
        card.style.gridArea = "1 / 1";
        card.style.transform = `translate(${column * step}px, ${y}px)`;
        bottoms[column] += heights[i] + gap;
      });
      element.style.height = `${Math.max(0, ...bottoms) - (cards.length ? gap : 0)}px`;
    }
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(element);
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [works, limit]);
  return grid;
}
