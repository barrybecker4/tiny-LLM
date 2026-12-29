// Draws a table of shares. The higher a share, the darker its cell, so that patterns stand out.

import { make, percent } from "./page.ts";

export interface Row {
  name: string;
  shares: number[];
  /** Starts a new group of rows with this heading. */
  group?: string;
}

/** `aboveColumns` is put in a row of its own, right above the columns. */
export function shareTable(corner: string, columns: string[], rows: Row[], aboveColumns?: HTMLElement): HTMLTableElement {
  const head = make("thead");
  if (aboveColumns) {
    const wide = make("td", "", aboveColumns);
    wide.colSpan = columns.length;
    head.append(make("tr", "", make("td"), wide));
  }
  head.append(make("tr", "", heading("col", corner), ...columns.map((column) => heading("col", column))));
  const body = make("tbody", "", ...rows.flatMap(({ name, shares, group }) => {
    const row = make("tr", "", heading("row", name), ...shares.map((share) => {
      const cell = make("td", share >= 0.7 ? "share dark" : "share", percent(share));
      cell.style.setProperty("--share", String(share));
      return cell;
    }));
    return group ? [groupHeading(group, columns.length + 1), row] : [row];
  }));
  const table = make("table", "shares", head, body);
  table.style.setProperty("--columns", String(columns.length));
  return table;
}

export function markColumn(table: HTMLTableElement, column: number): void {
  for (const row of table.querySelectorAll("tr:not(:has([colspan]))")) {
    [...row.children].forEach((cell, i) => cell.classList.toggle("current", i === column + 1));
  }
}

function groupHeading(text: string, columns: number): HTMLElement {
  const cell = heading("rowgroup", text);
  cell.colSpan = columns;
  return make("tr", "group", cell);
}

function heading(scope: string, text: string): HTMLTableCellElement {
  const cell = make("th", "", text);
  cell.scope = scope;
  return cell;
}
