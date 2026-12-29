// Draws how shares change from column to column, as lines. It is one more row of a table of shares, so each point stands
// right below the heading of its column.

import { explainOnHover, make, percent } from "./page.ts";
import type { Row } from "./table.ts";
import { shape } from "./diagram.ts";

const HEIGHT = 100;

export interface LineChart {
  body: HTMLTableSectionElement;
  /** Marks one column, and writes its shares in the legend. */
  mark(column: number): void;
}

export function lineChart(columns: string[], rows: Row[], pick: (column: number) => void): LineChart {
  const lines = rows.map(({ shares }, series) => shape("polyline", {
    points: shares.map((share, column) => `${column + 0.5},${(1 - share) * HEIGHT}`).join(" "), class: `series-${series}`,
  }));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((share) =>
    shape("line", { x1: 0, x2: columns.length, y1: (1 - share) * HEIGHT, y2: (1 - share) * HEIGHT }));
  const label = `A line chart: ${rows.map(({ name }) => name).join(", ")}. The table shows the same numbers.`;
  const drawing = shape("svg", { viewBox: `0 0 ${columns.length} ${HEIGHT}`, preserveAspectRatio: "none", role: "img", "aria-label": label }, ...grid, ...lines);
  const levels = [0, 0.5, 1].map((share) => {
    const text = make("span", "", percent(share));
    text.style.top = `${(1 - share) * 100}%`;
    return text;
  });
  const here = make("div", "here");
  const plot = make("div", "plot", drawing, here, ...levels);
  const columnAt = ({ clientX }: MouseEvent) => {
    const { left, width } = plot.getBoundingClientRect();
    return Math.max(0, Math.min(columns.length - 1, Math.floor(((clientX - left) / width) * columns.length)));
  };
  explainOnHover(plot, (event) => {
    const column = columnAt(event);
    return [`${columns[column]} stories`, ...rows.map(({ name, shares }) => `${percent(shares[column])} ${name}`)].join("\n");
  });
  plot.addEventListener("click", (event) => pick(columnAt(event)));

  const values = rows.map(() => make("b"));
  const legend = make("ul", "", ...rows.map(({ name }, series) => make("li", `series-${series}`, `${name} `, values[series])));
  const wide = make("td", "", plot);
  wide.colSpan = columns.length;
  const mark = (column: number) => {
    here.style.left = `${((column + 0.5) / columns.length) * 100}%`;
    here.replaceChildren(...rows.map(({ shares }, series) => {
      const dot = make("i", `series-${series}`);
      dot.style.top = `${(1 - shares[column]) * 100}%`;
      return dot;
    }));
    values.forEach((value, series) => { value.textContent = percent(rows[series].shares[column]); });
  };
  return { body: make("tbody", "chart", make("tr", "", make("td", "", legend), wide)), mark };
}
