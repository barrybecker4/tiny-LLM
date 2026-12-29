// Small helpers for building the page.

/** Finds a part of the page by its id. */
export function find<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The page has no "${id}".`);
  return element as T;
}

/** Makes a new part. Text always goes in as plain text, never as HTML, because people can type anything. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = "", ...contents: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...contents);
  return element;
}

export function button(text: string, onClick: () => void): HTMLButtonElement {
  const element = make("button", "", text);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

export function percent(share: number): string {
  const rounded = Math.round(share * 100);
  if (rounded === 0 && share > 0) return "<1%";
  // Nothing the model says is ever completely certain.
  return rounded === 100 && share < 1 ? ">99%" : `${rounded}%`;
}

/** One thing we found, for the bottom of an experiment's page. */
export function finding(title: string, text: string, ...more: Node[]): HTMLElement {
  return make("div", "", make("h3", "", title), make("p", "", text), ...more);
}
