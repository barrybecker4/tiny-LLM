// Change the story: changes one name, and follows the effect of that change from word to word until it reaches the answer.

import type { QuestionKind } from "../model/stories.ts";
import { decode, encode, WORDS } from "../model/words.ts";
import { chancesAfter } from "../model/writer.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { KIND_NAMES, ROLES, type Findings, type Role } from "./findings.ts";
import { guessCard, guessKey } from "./guesses.ts";
import { carriersAt, isPerson, replacements, swapWord, type Swap } from "./news.ts";
import { button, find, labelOf, make, percent } from "./page.ts";
import { openSession, savePlace } from "./session.ts";
import { buildStory, miniStory, sentencesOf } from "./story.ts";
import { shareTable } from "./table.ts";
import { best, inkFor, mostSeen } from "./thought.ts";
import { fetchFindings, fetchModel, orExplain } from "./trained.ts";

const SECONDS_PER_STAGE = 2;

const play = find("play");
const model = await orExplain(fetchModel());
const STAGES = ["Before layer 1", ...model.layers.map((_, i) => `After layer ${i + 1}`)];
let words: number[] = [];
let swap: Swap | undefined;
/** For each stage we have tested so far, how much of the effect each word carries. */
let carried: Float64Array[] = [];
let stage = 0;
let summaries: Record<QuestionKind, HTMLDetailsElement> | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

function read(asked?: Asked): void {
  stop();
  find("lab").hidden = !asked;
  swap = undefined;
  if (!asked) return;
  words = asked.words;
  arrangeFindings();
  // Start with a change that matters: the last one that changes the answer. Someone who is already in the story is best.
  const answer = "answer" in asked.truth ? asked.truth.answer : "";
  const story = words.slice(0, words.lastIndexOf(encode(".")[0])); // Changing the question itself is less interesting.
  const changes = [...story.keys()].reverse().flatMap((at) => replacements(words, at).map((option) => ({ at, ...option })))
    .filter((option) => option.answer !== answer);
  // If a name is selected on another page, change that one.
  const { at: selected, layer } = openSession().place;
  const here = changes.filter(({ at }) => at === selected);
  const options = here.length > 0 ? here : changes;
  const first = options.find(({ word }) => words.includes(word)) ?? options[0];
  if (first) return change(first.at, first.word, layer);
  change(words.findIndex(isPerson));
}

/** Changes the name at a position, or only picks the position if there is no new name yet. */
function change(at: number, name = words[at], startAt = 0): void {
  stop();
  carried = [];
  stage = startAt;
  const changed = swapWord(model, words, at, name);
  swap = changed;
  buildStory(changed.words.after, (position) => { savePlace({ at: position }); change(position); });
  document.querySelectorAll<HTMLButtonElement>("#story .word").forEach((word, i) => {
    word.disabled = !isPerson(words[i]);
    word.classList.toggle("fixed", isPerson(words[i]) && replacements(words, i).length === 0);
    word.setAttribute("aria-pressed", String(i === at));
  });
  drawPeople(at, name);
  drawComparison(changed);
  drawAnswers(changed);
  const answerMoved = changed.answers.before !== changed.answers.after;
  find("journey").hidden = !answerMoved;
  find("next").hidden = false;
  find("next").textContent = labelOf(decode([changed.answers.after]));
  document.querySelectorAll<HTMLButtonElement>("#story .word").forEach((word, i) => {
    word.classList.toggle("changed", i === at && name !== words[at]);
  });
  if (answerMoved) findCarriers(changed);
  else {
    find("narration").textContent = name === words[at] ? ""
      : `The answer is still “${decode([changed.answers.after])}”, so there is no effect to follow. Try another change.`;
  }
}

/** Offers everyone who could be in this place without breaking the rules of the world. */
function drawPeople(at: number, chosen: number): void {
  const options = replacements(words, at).map(({ word }) => word);
  find("people").replaceChildren(make("span", "", `Replace ${WORDS[words[at]]} with`), ...options.map((word) => {
    const person = button(WORDS[word], () => change(at, word));
    person.setAttribute("aria-pressed", String(word === chosen));
    return person;
  }));
  if (options.length === 0) {
    find("people").textContent = `Replacing ${WORDS[words[at]]} here would break the rules of the story or make the question impossible to answer. For example, later events may `
      + "depend on this particular person.";
  }
}

/** Says what we changed, and shows the original sentence above the changed one. */
function drawComparison({ words: { before, after }, at }: Swap): void {
  const sentences = sentencesOf(before);
  const index = sentences.findIndex((positions) => positions.includes(at));
  const where = index === sentences.length - 1 ? "the question" : `sentence ${index + 1}`;
  const [old, now] = [before, after].map((numbers) => WORDS[numbers[at]]);
  const isChanged = old !== now;
  find("story-title").textContent = isChanged ? `Changed story: ${where}, ${old} → ${now}` : `Original story: ${old} in ${where} is selected`;
  const sentence = (numbers: number[]) => sentences[index].map((i) => {
    const space = i === sentences[index][0] || /^[.?]$/.test(WORDS[numbers[i]]) ? "" : " ";
    return i === at ? make("strong", "", space, WORDS[numbers[i]]) : space + WORDS[numbers[i]];
  });
  find("old-and-new").replaceChildren(...(isChanged ? [["Original", before], ["Changed", after]] as const : []).map(([name, numbers]) =>
    make("div", "", make("dt", "", name), make("dd", "", ...sentence(numbers)))));
}

function drawAnswers({ words: { before, after }, at }: Swap): void {
  const cards = [guessCard(`Original: ${WORDS[before[at]]}`, best(chancesAfter(model, before)))];
  if (before[at] !== after[at]) cards.push(guessCard(`Changed: ${WORDS[after[at]]}`, best(chancesAfter(model, after))));
  find("answers").replaceChildren(...cards, guessKey(3));
}

/** Tests the stages one after another. That takes a moment, because every word needs a test of its own. */
async function findCarriers(tested: Swap): Promise<void> {
  for (const i of STAGES.keys()) {
    drawJourney(tested);
    await new Promise((resolve) => setTimeout(resolve, 20)); // Gives the browser a moment to draw.
    if (swap !== tested) return; // Someone changed something else.
    carried.push(carriersAt(tested, i));
    if (i === stage) show(i);
  }
  drawJourney(tested);
}

/** Draws one small copy of the story for every stage. */
function drawJourney({ words: { after }, at }: Swap): void {
  find("journey-stages").replaceChildren(...STAGES.map((name, i) => {
    const amounts = carried[i];
    const card = button("", () => { stop(); go(i); });
    card.disabled = !amounts;
    card.append(make("strong", "", name), miniStory(after, amounts ?? new Float64Array(after.length), (word) => (word === at ? "from" : "")),
      make("small", "", amounts ? describe(after, amounts) : "Testing every word…"));
    card.setAttribute("aria-pressed", String(i === stage));
    return card;
  }));
}

/** Shows one stage on the big story. */
function show(i: number): void {
  if (!swap || !carried[i]) return;
  stage = i;
  document.querySelectorAll<HTMLElement>("#story .word").forEach((word, position) => {
    word.style.setProperty("--ink-amount", String(inkFor(carried[i][position])));
    word.dataset.share = percent(carried[i][position]);
    word.classList.toggle("much", carried[i][position] >= 0.05);
  });
  find("narration").textContent = `${STAGES[i]}: ${describe(swap.words.after, carried[i])}`;
  drawJourney(swap);
}

/** Goes to a stage because someone asked for it, so the other pages go there, too. */
function go(i: number): void {
  if (carried[i]) savePlace({ layer: i, head: undefined });
  show(i);
}

/** Says which words restore the original answer when we put their original numbers back. */
function describe(numbers: number[], amounts: Float64Array): string {
  const sentences = sentencesOf(numbers);
  const carriers = mostSeen(amounts, 2).filter((i) => amounts[i] >= 0.2)
    .map((i) => `“${WORDS[numbers[i]]}” in sentence ${sentences.findIndex((positions) => positions.includes(i)) + 1} (${percent(amounts[i])})`);
  if (carriers.length === 0) {
    return "Substituting any single position had little effect here. The effect may be spread across several positions, so substituting just one isn’t enough.";
  }
  return `Restoring the original numbers at ${carriers.join(" and ")} brings the chance of the original answer back.`;
}

function stop(): void {
  clearInterval(timer);
  timer = undefined;
  play.textContent = "Play through the layers";
}

function start(): void {
  go(0);
  play.textContent = "Stop";
  timer = setInterval(() => {
    if (!carried[stage + 1]) return; // Still testing.
    go(stage + 1);
    if (stage === STAGES.length - 1) stop();
  }, SECONDS_PER_STAGE * 1000);
}

/** The conclusions are ours, but every number comes from the measurements. */
function summarize({ news: { carried, swaps }, handover }: Findings): Record<QuestionKind, HTMLDetailsElement> {
  const [PLACE, TO, MARK]: Role[] = ["the place in its sentence", "“to” in its sentence", "the question mark"];
  const { "where is person": person, "who has thing": holder, "where is thing": thing } = carried;
  const summary = (kind: QuestionKind, title: string, text: string) => make("details", "summary",
    make("summary", "", `${KIND_NAMES[kind]} ${title}`),
    make("p", "", text),
    make("div", "scroll", make("p", "hint", `Average across ${swaps} stories in which we changed the person who performed an action. Only cases where the answer changed and `
      + "the model answered both stories correctly are included. The columns don’t always add up to 100%, because the effect can also be spread across several positions."),
      shareTable("Where we restored the numbers", STAGES, ROLES.map((role) => ({ name: role[0].toUpperCase() + role.slice(1), shares: carried[kind][role] })))));
  return {
    "where is person": summary("where is person", "The place takes note", `If someone goes somewhere, the place at the end of that sentence picks up the effect `
      + `in layer 1. After it, restoring the original numbers at the place brings back ${percent(person[PLACE][1])} of the original `
      + `answer’s chance, and restoring only the changed name brings back nothing — that name still has its own numbers. In layer `
      + `2, the “?” collects the effect from the place. This fits what we found on the tab “Brain surgery”, where you `
      + `switch parts of the model off: without one head in layer 1, which looks from the place back to the person, the model often `
      + `gets this question wrong.`),
    "who has thing": summary("who has thing", "A small word takes note", `Here the effect goes to a word you would never guess: “to”, in “took the `
      + `ball to”. After layer 1, restoring its original numbers brings back ${percent(holder[TO][1])} of the original answer’s chance. `
      + "Nobody told the model to keep notes there. But at that word, it has just read who took what."),
    "where is thing": summary("where is thing", "The effect has to wait", `This question takes two steps. After layer 2, restoring the place still `
      + `brings back ${percent(thing[PLACE][2])} of the original answer’s chance, and restoring the “?” only ${percent(thing[MARK][2])}. `
      + `The “?” picks the effect up in layer 3, one layer later than for the other questions. By then, the place has found out what `
      + `was brought there: we also tested ${handover.swaps} other stories, this time changing who received the object. After layer 2, `
      + `restoring the place where they went brought back ${percent(handover.carried["the place they go to"][2])} of the original `
      + `answer’s chance, and restoring the “?” brought back none of it yet.`),
  };
}

/** Puts the summary for the current kind of question first, and closes the others. */
function arrangeFindings(): void {
  if (!summaries) return;
  const question = decode(words).match(/[^.]*$/)![0];
  const kind: QuestionKind = question.includes("Who") ? "who has thing" : question.includes("the") ? "where is thing" : "where is person";
  const first = summaries[kind];
  if (find("found").firstElementChild === first) return;
  for (const each of Object.values(summaries)) each.open = each === first;
  find("found").replaceChildren(first, ...Object.values(summaries).filter((each) => each !== first));
}

play.addEventListener("click", () => (timer === undefined ? start() : stop()));
const findings = await fetchFindings();
if (findings) summaries = summarize(findings);
buildAsker(read, true, "Original story");
