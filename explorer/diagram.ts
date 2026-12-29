// Draws the whole network for one word: its row of 64 numbers at the bottom, then every part it passes on the way up.

import { WORDS } from "../model/words.ts";
import { flowInto, flowOutOf, rowOf, type Activity, type Unit } from "./activity.ts";
import { labelOf, percent } from "./page.ts";
import { best, mostSeen } from "./thought.ts";

/** The parts of the picture, from bottom to top. Rows of numbers take turns with the units that change them. */
interface Level {
  kind: "row" | Unit["kind"];
  /** The layer it belongs to. For a row, its place in `Activity.rows` instead. */
  index: number;
  count: number;
  top: number;
  height: number;
}

const LEFT = 106;
const WIDTH = 576;
const RIGHT = LEFT + WIDTH;
/** The guesses stand to the right of the network. */
const TOTAL = RIGHT + 122;
const GAP = 27;
const HEIGHTS = { row: 11, head: 38, detector: 11, word: 12 };
/** Numbers in the rows are rarely bigger than this. Bigger ones get the same full color. */
export const FULL = 16;
/** While nothing is chosen, we only draw this many connections between two levels: the strongest ones. */
const STRONGEST = 36;

/** Makes a shape inside a drawing. */
export function shape(tag: string, attributes: Record<string, string | number>, ...contents: (Node | string)[]): SVGElement {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...contents);
  return element;
}

/** Green for numbers above 0, purple for numbers below, and stronger colors for bigger numbers. */
export function paint(element: SVGElement, value: number, full: number): void {
  element.style.fill = value < 0 ? "var(--minus)" : "var(--plus)";
  element.style.fillOpacity = String(Math.min(1, Math.sqrt(Math.abs(value) / full)));
}

export class Diagram {
  private readonly svg: SVGSVGElement;
  private readonly levels: Level[] = [];
  private readonly lines = shape("g", { class: "lines" });
  /** For every level, the shapes that change color. */
  private readonly marks: SVGElement[][];
  /** Two rows below the network: what the word's row starts from. */
  private readonly sources: SVGElement[][];
  private readonly texts = new Map<string, SVGElement>();

  constructor(svg: SVGSVGElement, { model }: Activity) {
    this.svg = svg;
    const { layers, heads, detectors, size } = model.shape;
    const plan: Omit<Level, "top" | "height">[] = [{ kind: "row", index: 0, count: size }];
    for (let layer = 0; layer < layers; layer++) {
      plan.push({ kind: "head", index: layer, count: heads }, { kind: "row", index: layer * 2 + 1, count: size },
        { kind: "detector", index: layer, count: detectors }, { kind: "row", index: layer * 2 + 2, count: size });
    }
    plan.push({ kind: "word", index: layers, count: WORDS.length });
    let top = 74;
    for (const level of plan.reverse()) {
      this.levels.unshift({ ...level, top, height: HEIGHTS[level.kind] });
      top += HEIGHTS[level.kind] + GAP;
    }
    const bands = model.layers.map((_, layer) => this.drawBand(layer));
    this.marks = this.levels.map((level) => Array.from({ length: level.count }, (_, i) => this.drawMark(level, i)));
    this.sources = [top - 6, top + 20].map((y) => Array.from({ length: size }, (_, i) => cell(i, size, y, HEIGHTS.row)));
    // Every number also goes straight up, past the units, because they only add to it.
    const [start, end] = [this.levels[0], this.levels.at(-2)!];
    const straight = Array.from({ length: size }, (_, i) => `M${this.x(start, i)} ${start.top}V${end.top}`).join("");
    const word = top + 78;
    const fan = [0, 21, 42, 63].map((i) => `M${LEFT + WIDTH / 2} ${word - 17}L${this.x(start, i)} ${top + 32}`).join("");
    svg.setAttribute("viewBox", `0 0 ${TOTAL} ${word + 20}`);
    svg.replaceChildren(...bands, shape("path", { class: "straight", d: straight + fan }), this.lines,
      ...this.marks.flat(), ...this.sources.flat(),
      shape("text", { x: LEFT - 10, y: start.top + 10, class: "side" }, "64 numbers"),
      shape("text", { x: LEFT + WIDTH / 2, y: top - 12, class: "plus" }, "="),
      shape("text", { x: LEFT + WIDTH / 2, y: top + 16, class: "plus" }, "+"),
      shape("text", { x: LEFT - 10, y: top + 4, class: "side" }, "Which word"),
      shape("text", { x: LEFT - 10, y: top + 30, class: "side" }, "Its position"),
      shape("rect", { x: LEFT + WIDTH / 2 - 52, y: word - 17, width: 104, height: 32, rx: 6, class: "chosen-word" }),
      shape("text", { x: LEFT + WIDTH / 2 - 64, y: word + 4, class: "side start" }, "Start here, then go up ↑"),
      this.text("chosen", { x: LEFT + WIDTH / 2, y: word + 5, class: "chosen-text" }),
      shape("text", { x: LEFT - 10, y: this.levels.at(-1)!.top + 11, class: "side" }, "Next word"),
      this.text("answer", { x: RIGHT + 12, y: this.levels.at(-1)!.top + 11, class: "guess-text final" }),
      ...model.layers.map((_, layer) =>
        this.text(`guess ${layer}`, { x: RIGHT + 12, y: this.levels[layer * 4 + 4].top + 10, class: "guess-text" })));
  }

  /** Lights up the network for the word at position `at`. If a unit is chosen, only its connections are drawn. */
  draw(activity: Activity, at: number, chosen?: Unit): void {
    const { rows, layers, peeks, words } = activity;
    const chances = rowOf(peeks.at(-1)!, at);
    const reach = layers.map(({ added }) => added.map((each) => Math.hypot(...rowOf(each, at))));
    const furthest = Math.max(...reach.flat());
    this.levels.forEach(({ kind, index }, l) => this.marks[l].forEach((mark, i) => {
      if (kind === "row") paint(mark, rowOf(rows[index], at)[i], FULL);
      else if (kind === "detector") paint(mark, rowOf(layers[index].firing, at)[i], FULL);
      else if (kind === "word") mark.style.setProperty("--chance", String(chances[i]));
      else {
        const all = rowOf(layers[index].attention[i], at);
        const [most] = mostSeen(all, 1);
        mark.style.setProperty("--strength", String(reach[index][i] / furthest));
        mark.querySelector(".target")!.textContent = labelOf(WORDS[words[most]]);
        mark.querySelector(".share")!.textContent = percent(all[most]);
      }
      mark.classList.toggle("chosen", kind === chosen?.kind && index === chosen.layer && i === chosen.index);
    }));
    [activity.meaning, activity.position].forEach((source, s) => {
      this.sources[s].forEach((mark, i) => paint(mark, rowOf(source, at)[i], FULL));
    });
    this.texts.get("chosen")!.textContent = labelOf(WORDS[words[at]]);
    const guess = (all: Float64Array) => best(all, 1).map(({ word, chance }) => `${labelOf(word)} ${percent(chance)}`)[0];
    this.texts.get("answer")!.textContent = guess(chances);
    layers.forEach((_, layer) => (this.texts.get(`guess ${layer}`)!.textContent = guess(rowOf(peeks[layer + 1], at))));

    this.lines.replaceChildren(...this.levels.flatMap(({ kind, index, count }, l) => {
      if (kind === "row" || (chosen && !(kind === chosen.kind && index === chosen.layer))) return [];
      const units = chosen ? [chosen] : Array.from({ length: count }, (_, i) => ({ kind, layer: index, index: i }));
      return [true, false].flatMap((below) => this.linesFor(units, l, below, activity, at, !!chosen));
    }));
  }

  /** The connections between some units of a level and the row below or above them. */
  private linesFor(units: Unit[], l: number, below: boolean, activity: Activity, at: number, all: boolean): SVGElement[] {
    const flow = below ? flowInto : flowOutOf;
    const links = units.flatMap((unit) => [...flow(activity, at, unit)].map((amount, i) => ({ unit, i, amount })))
      .filter(({ amount }) => amount !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    if (links.length === 0) return [];
    const strongest = Math.abs(links[0].amount);
    const level = this.levels[l];
    const row = this.levels[below ? l - 1 : l + 1];
    return links.slice(0, all ? links.length : STRONGEST).map(({ unit, i, amount }) => {
      const share = Math.abs(amount) / strongest;
      const [x1, y1] = [this.x(level, unit.index), below ? level.top + level.height : level.top];
      const [x2, y2] = [this.x(row, i), below ? row.top : row.top + row.height];
      const sign = below && unit.kind === "head" ? "asks" : amount < 0 ? "minus" : "plus";
      const line = shape("path", { class: sign, d: `M${x1} ${y1}L${x2} ${y2}` });
      line.style.strokeOpacity = String(all ? 0.12 + 0.88 * share : 0.65 * share);
      line.style.strokeWidth = String(all ? 0.5 + 3 * share : 0.5 + 1.2 * share);
      return line;
    });
  }

  /** Scrolls to a unit, or to the word that goes in at the bottom. */
  scrollTo(unit?: Unit): void {
    const level = this.levels.findIndex(({ kind, index }) => kind === unit?.kind && index === unit.layer);
    const target = unit ? this.marks[level][unit.index] : this.svg; // The word that goes in is at its lower end.
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: unit ? "center" : "end", inline: "center", behavior: isCalm ? "auto" : "smooth" });
  }

  /** What is under the mouse: a number in a row, a unit, or nothing. */
  find(event: MouseEvent): { unit?: Unit; row?: number; index: number } | undefined {
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(this.svg.getScreenCTM()!.inverse());
    if (x < LEFT || x >= RIGHT) return undefined;
    const level = this.levels.find(({ kind, top, height }) => y >= top - (kind === "word" ? 64 : 6) && y <= top + height + 6);
    if (!level) return undefined;
    const index = Math.floor(((x - LEFT) / WIDTH) * level.count);
    return level.kind === "row" ? { row: level.index, index } : { unit: { kind: level.kind, layer: level.index, index }, index };
  }

  /** The unit you reach from another one with an arrow key. */
  step({ kind, layer, index }: Unit, across: number, up: number): Unit {
    const all = this.levels.filter((level) => level.kind !== "row");
    const from = all.findIndex((level) => level.kind === kind && level.index === layer);
    const to = all[Math.min(all.length - 1, Math.max(0, from + up))];
    const wanted = up ? Math.floor(((index + 0.5) / all[from].count) * to.count) : index + across;
    return { kind: to.kind as Unit["kind"], layer: to.index, index: Math.min(to.count - 1, Math.max(0, wanted)) };
  }

  private x({ count }: { count: number }, i: number): number {
    return LEFT + ((i + 0.5) / count) * WIDTH;
  }

  private drawMark(level: Level, i: number): SVGElement {
    const { kind, count, top, height } = level;
    const x = this.x(level, i);
    if (kind === "row") return cell(i, count, top, height);
    if (kind === "detector") return shape("circle", { cx: x, cy: top + height / 2, r: 3.9, class: "detector" });
    if (kind === "word") {
      return shape("g", { class: "next-word" }, shape("circle", { cx: x, cy: top + height / 2, r: 5.5 }),
        shape("text", { transform: `translate(${x + 4} ${top - 5}) rotate(-90)` }, labelOf(WORDS[i])));
    }
    const width = WIDTH / count - 4;
    return shape("g", { class: "head" }, shape("rect", { x: x - width / 2, y: top, width, height, rx: 7 }),
      shape("text", { x, y: top + 16, class: "target" }), shape("text", { x, y: top + 31, class: "share" }));
  }

  private drawBand(layer: number): SVGElement {
    const [heads, informed, detectors, last] = this.levels.slice(layer * 4 + 1);
    const label = ({ top, height }: Level, text: string) => shape("text", { x: LEFT - 10, y: top + height / 2 + 5, class: "side" }, text);
    const height = heads.top + heads.height - last.top + 24;
    return shape("g", {}, shape("rect", { x: 0, y: last.top - 18, width: TOTAL, height, rx: 10, class: "band" }),
      shape("text", { x: 12, y: last.top - 4, class: "layer-name" }, `Layer ${layer + 1}`),
      label(last, "After detectors"), label(informed, "After heads"), label(detectors, `${detectors.count} detectors`), label(heads, `${heads.count} heads`));
  }

  private text(name: string, attributes: Record<string, string | number>): SVGElement {
    const element = shape("text", attributes);
    this.texts.set(name, element);
    return element;
  }
}

function cell(i: number, count: number, y: number, height: number): SVGElement {
  const width = WIDTH / count;
  return shape("rect", { x: LEFT + i * width + 0.75, y, width: width - 1.5, height, rx: 1.5, class: "cell" });
}
