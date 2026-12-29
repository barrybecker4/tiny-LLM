// Small helpers for building the page.

import { END } from "../model/words.ts";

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

/** How we show one of the model's tokens. Almost all of them look like themselves. */
export function labelOf(token: string): string {
  return token === END ? "end of text" : token;
}

/** One thing we found, for the bottom of an experiment's page. */
export function finding(title: string, text: string, ...more: Node[]): HTMLElement {
  return make("div", "", make("h3", "", title), make("p", "", text), ...more);
}

const tip = make("div");
tip.id = "tip";

/** Shows a note next to the mouse while it is over a drawing. No text means no note. */
export function explainOnHover(drawing: Element, textAt: (event: MouseEvent) => string | undefined): void {
  drawing.addEventListener("pointermove", (event) => {
    const { clientX, clientY } = event as PointerEvent;
    tip.textContent = textAt(event as PointerEvent) ?? "";
    document.body.append(tip);
    tip.style.left = `${Math.max(8, Math.min(clientX + 14, document.documentElement.clientWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${clientY - tip.offsetHeight - 10}px`;
  });
  drawing.addEventListener("pointerleave", () => tip.remove());
}
