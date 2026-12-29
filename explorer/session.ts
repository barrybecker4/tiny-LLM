// Remembers the current story while the browser tab is open, so that every page goes on with the same one.

/** What a visitor looks at in the story. A page only uses what it can show. */
export interface Place {
  /** The position of the selected word. */
  at?: number;
  /** 0 is before the first layer, 1 is the first layer, and so on. */
  layer?: number;
  /** One attention head of that layer, counted from 0. */
  head?: number;
}

const NAME = "tiny-llm-story";

export function openSession(): { text?: string; place: Place } {
  try {
    return { place: {}, ...JSON.parse(sessionStorage.getItem(NAME) ?? "{}") };
  } catch {
    return { place: {} }; // Some browsers don't allow saving. Then every page starts with the example.
  }
}

/** Saves the story. The selected word and layer belong to one story, so another story starts without them. */
export function saveText(text: string): void {
  if (text !== openSession().text) save({ text, place: {} });
}

/** Saves what is selected now. What the page doesn't mention stays the same. */
export function savePlace(change: Place): void {
  const { text, place } = openSession();
  save({ text, place: { ...place, ...change } });
}

function save(session: { text?: string; place: Place }): void {
  try {
    sessionStorage.setItem(NAME, JSON.stringify(session));
  } catch { /* See above. */ }
}
