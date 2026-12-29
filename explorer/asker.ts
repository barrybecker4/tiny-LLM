// The place where you write a story and pick a question. Every page of the explorer has one. It only shows the story until
// you want to edit it, so that it leaves more room for the pictures.

import { createRandom } from "../model/random.ts";
import { writeStory } from "../model/stories.ts";
import { LONGEST_TEXT } from "../model/transformer.ts";
import { encode, END, WORDS } from "../model/words.ts";
import { PEOPLE, PLACES, THINGS } from "../model/world.ts";
import { button, find, make } from "./page.ts";
import { RULES_ORIGIN, rulesList } from "./rules.ts";
import { openSession, saveText } from "./session.ts";
import { check, fixCapitals, questionsAbout, splitQuestion, unknownWords, type Verdict } from "./text.ts";

const FIRST_TEXT =
  "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball?";

/** A text that the model can read. */
export interface Asked {
  words: number[];
  truth: Verdict;
}

const input = make("textarea");
const problem = make("p");
const questions = make("div");
const random = createRandom(Date.now());
/** The story as plain text, and the label above it when you edit it instead. */
const current = make("p");
const label = make("label");
const edit = button("Edit story", () => {
  setEditing(!isEditing);
  (isEditing ? input : edit).focus();
});
let isEditing = false;

/**
 * Builds the asker, and calls `hear` whenever there is a new text, or with undefined if the model can't read it.
 * `name` is what this page calls the story. An experiment needs to know the right answer, so it is strict: the text must make sense and end with a question.
 */
export function buildAsker(hear: (asked?: Asked) => void, strict: boolean, name = "Your story"): void {
  const read = () => {
    const text = fixCapitals(input.value.trim());
    drawQuestions(text, read);
    const truth = check(text);
    problem.textContent = findProblem(text) ?? (strict && "problem" in truth ? explain(text, truth.problem) : "");
    // A story with a problem has to be edited, so we don't make anyone look for the button.
    setEditing(isEditing || problem.textContent !== "");
    edit.style.visibility = problem.textContent === "" ? "" : "hidden"; // It keeps its space, so that the field doesn't move while you type.
    current.replaceChildren(make("strong", "", `${name}: `), text);
    reset.hidden = text === FIRST_TEXT;
    saveText(text);
    hear(problem.textContent === "" ? { words: encode(text), truth } : undefined);
  };
  input.id = "text";
  input.rows = 3;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.addEventListener("input", read);
  label.textContent = `${name}, ending with a question`;
  label.htmlFor = input.id;
  current.id = "current-story";
  edit.id = "edit-story";
  problem.id = "problem";
  problem.role = "status";
  questions.id = "questions";
  questions.role = "group";
  questions.ariaLabel = "Ask";
  const another = button("New story", () => {
    const { text, question } = writeStory(random, "test"); // Test stories are ones it has never practiced on.
    setText(`${text} ${question}`, read);
  });
  another.id = "new-story";
  const reset = button("Reset to the example story", () => {
    isEditing = false;
    setText(FIRST_TEXT, read);
    edit.focus(); // This button is gone now.
  });
  reset.id = "reset-story";
  find("asker").append(make("div", "story-line", make("div", "", label, input, current), edit), problem,
    make("div", "asking", make("span", "", "Ask"), questions, make("div", "other-stories", reset, another)), wordBank(read));
  setText(openSession().text || FIRST_TEXT, read);
}

/** Shows the field for the story, or only the story. */
function setEditing(editing: boolean): void {
  isEditing = editing;
  label.hidden = input.hidden = !editing;
  current.hidden = editing;
  edit.textContent = editing ? "Done" : "Edit story";
}

function setText(text: string, read: () => void): void {
  input.value = text;
  read();
}

/** The reason why the model can't read a text, if there is one. */
function findProblem(text: string): string | undefined {
  if (text === "") return "Write a story, or press “New story”.";
  const unknown = unknownWords(text);
  if (unknown.length > 0) {
    const names = unknown.map((word) => `“${word}”`).join(", ");
    return `The model has never seen ${names}. Open “Words and rules” to see the words it knows.`;
  }
  return encode(text).length > LONGEST_TEXT ? `A text can have at most ${LONGEST_TEXT} tokens, and yours has ${encode(text).length}. Each word and each punctuation mark counts as one.` : undefined;
}

function explain(text: string, problem: string): string {
  return text.endsWith("?") ? `This tab needs a story that makes sense. ${problem}` : "End your text with a question, or pick one below.";
}

/** Offers a question about everyone and everything in the story. */
function drawQuestions(text: string, read: () => void): void {
  const { story, question } = splitQuestion(text);
  questions.replaceChildren(...questionsAbout(story).map((suggestion) => {
    const chip = button(suggestion, () => setText(`${story} ${suggestion}`, read));
    chip.setAttribute("aria-pressed", String(suggestion === question));
    return chip;
  }));
}

function wordBank(read: () => void): HTMLElement {
  const others = WORDS.filter((word) => ![...PEOPLE, ...PLACES, ...THINGS, END].includes(word));
  const groups = { People: PEOPLE, Places: PLACES, Things: THINGS, Others: others };
  const bank = make("div", "", ...Object.entries(groups).map(([name, words]) =>
    make("div", "", make("span", "", name), ...words.map((word) => button(word, () => {
      const { selectionStart, selectionEnd, value } = input;
      const space = selectionStart > 0 && !/\s$/.test(value.slice(0, selectionStart)) && !/[.?]/.test(word) ? " " : "";
      isEditing = true;
      input.setRangeText(space + word, selectionStart, selectionEnd, "end");
      read();
    })))));
  bank.id = "word-bank";
  const examples = make("em", "", "Ann went to the park. Ann took the ball to the park. Ann gave the ball to Bill.");
  return make("details", "", make("summary", "", "Words and rules"),
    make("p", "", "The model knows three kinds of sentences: ", examples), make("p", "", `In its tiny world, some rules hold. ${RULES_ORIGIN}`), rulesList(),
    make("p", "", `These are the only words the model has ever seen. Each word and each punctuation mark is a separate piece, called a `, make("strong", "", "token"),
      ". The model can also produce ", make("strong", "", "end of text"), ", a signal to stop writing."), bank);
}
