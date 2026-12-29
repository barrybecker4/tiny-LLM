// Draws the story, one sentence on each line, and highlights the words that a word looks at.

import { WORDS } from "../model/words.ts";
import { find, labelOf, make, percent } from "./page.ts";
import { bestGuesses, inkFor, mostSeen, shares, type Thought } from "./thought.ts";

const story = find("story");
const next = make("span");
next.id = "next";
const beams = document.createElementNS("http://www.w3.org/2000/svg", "svg");
beams.setAttribute("aria-hidden", "true");
let words: HTMLButtonElement[] = [];
let shown: Thought | undefined;

/** Splits the positions of the words into sentences. Each ends with a period or a question mark. */
export function sentencesOf(numbers: readonly number[]): number[][] {
  const sentences: number[][] = [[]];
  numbers.forEach((number, i) => {
    sentences.at(-1)!.push(i);
    if (/[.?]/.test(WORDS[number]) && i < numbers.length - 1) sentences.push([]);
  });
  return sentences;
}

/** Puts a new text on the page. `choose` is called with a word's position when someone clicks it. */
export function buildStory(numbers: readonly number[], choose: (position: number) => void): void {
  words = numbers.map((number, i) => {
    const word = make("button", "word", labelOf(WORDS[number]));
    word.type = "button";
    word.addEventListener("click", () => choose(i));
    return word;
  });
  const lines = sentencesOf(numbers).map((sentence) => make("div", "sentence", ...sentence.map((i) => words[i])));
  lines.at(-1)!.append(next);
  shown = undefined; // The lines belonged to the text before this one.
  beams.replaceChildren();
  story.replaceChildren(beams, ...lines);
}

/** Draws a tiny copy of a story, with a block for every word. The more a word counts, the stronger its color. */
export function miniStory(numbers: readonly number[], amounts: Float64Array, classOf: (position: number) => string): HTMLElement {
  return make("span", "mini", ...sentencesOf(numbers).map((sentence) => make("div", "", ...sentence.map((i) => {
    const word = make("i", classOf(i));
    word.style.setProperty("--length", String(WORDS[numbers[i]].length));
    word.style.setProperty("--ink-amount", String(inkFor(amounts[i])));
    return word;
  }))));
}

/** Says what the colors, the lines and the percentages in a picture of attention mean. */
function attentionKey({ words: { length }, from, layer, head }: Thought): HTMLElement {
  const key = make("p", "key", make("span", "changed", "Outlined word: the selected position"));
  if (layer === 0) return key; // It hasn't looked at anything yet.
  key.append(
    make("span", "look", "Yellow: attention, meaning how much "
      + (head === undefined ? "the word draws on each position. This is the average of all 8 heads" : "this head draws on each position")),
    make("span", "curve", "Curves: from the selected word to words with at least 5% attention"),
    ...(from < length - 1 ? [make("span", "unused", "Gray words come later and aren’t used")] : []),
    make("span", "", "Percentages: shares of attention, which add up to 100%. Only the top 3 of at least 5% are printed. Point at any other word to see its share."),
  );
  return key;
}

/** Shows one moment: the attention in one layer, and the guess that follows it. */
export function drawStory(thought: Thought): void {
  shown = thought;
  const all = shares(thought);
  const top = new Set(mostSeen(all, 3));
  words.forEach((word, i) => {
    word.style.setProperty("--ink-amount", String(inkFor(all[i])));
    word.dataset.share = i <= thought.from && thought.layer > 0 ? percent(all[i]) : "";
    word.classList.toggle("much", all[i] >= 0.05 && top.has(i));
    word.classList.toggle("later", i > thought.from);
    word.setAttribute("aria-pressed", String(i === thought.from));
  });
  next.hidden = thought.from !== words.length - 1;
  next.textContent = labelOf(bestGuesses(thought, thought.layer, 1)[0].word);
  story.querySelector(".key")?.remove();
  beams.after(attentionKey(thought));
  drawBeams(all, thought.from);
}

/** Draws a line to every word that gets at least 5% of the attention. More attention makes a wider line. */
function drawBeams(all: Float64Array, from: number): void {
  const corner = story.getBoundingClientRect();
  const place = (i: number) => {
    const box = words[i].getBoundingClientRect();
    const [x, top, bottom] = [box.left + box.width / 2 - corner.left, box.top - corner.top, box.bottom - corner.top];
    return { x, top, bottom };
  };
  const start = place(from);
  beams.replaceChildren(...[...all.keys()].filter((i) => i !== from && all[i] >= 0.05).map((i) => {
    const end = place(i);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    // Words on the same line are joined by a dip below it. Others are joined from the top of one to the bottom of the other.
    const sameLine = Math.abs(end.top - start.top) < 4;
    const bend = sameLine ? 22 : (start.top - end.bottom) / 2;
    path.setAttribute("d", sameLine
      ? `M${start.x} ${start.bottom} C${start.x} ${start.bottom + bend} ${end.x} ${end.bottom + bend} ${end.x} ${end.bottom}`
      : `M${start.x} ${start.top} C${start.x} ${start.top - bend} ${end.x} ${end.bottom + bend} ${end.x} ${end.bottom}`);
    path.style.strokeWidth = String(2 + all[i] * 10);
    path.style.opacity = String(0.6 + all[i] * 0.4);
    return path;
  }));
}

// The words move when the window changes size, so the lines have to follow.
new ResizeObserver(() => { if (shown) drawBeams(shares(shown), shown.from); }).observe(story);
