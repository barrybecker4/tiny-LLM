// A second opinion on every answer. The generator works forward, updating the world after each
// event. This checker shares none of that code: it reads only the finished text, and it works
// backward from the question. If two such different methods always agree, we can trust the answers.

const PATTERNS = {
  went: /^(\w+) went to the (\w+)$/,
  took: /^(\w+) took the (\w+) to the (\w+)$/,
  gave: /^(\w+) gave the (\w+) to (\w+)$/,
};

/** Answers a question about a story using only the words of the story. */
export function answerFromText(text: string, question: string): string {
  const sentences = split(text);
  const who = question.match(/^Who has the (\w+)\?$/);
  if (who) return holder(sentences, who[1]);
  const whereThing = question.match(/^Where is the (\w+)\?$/);
  if (whereThing) return place(sentences, holder(sentences, whereThing[1]));
  const wherePerson = question.match(/^Where is (\w+)\?$/);
  if (wherePerson) return place(sentences, wherePerson[1]);
  throw new Error(`The model doesn’t know this kind of question: “${question}”`);
}

/** Explains the first thing in a story that could not really happen, or returns undefined if it all makes sense. */
export function findMistake(text: string): string | undefined {
  const sentences = split(text);
  for (const [i, sentence] of sentences.entries()) {
    const before = sentences.slice(0, i);
    const isPlaced = (person: string) => mentions(before, person);
    const move = sentence.match(PATTERNS.went) ?? sentence.match(PATTERNS.took);
    const taken = sentence.match(PATTERNS.took);
    const given = sentence.match(PATTERNS.gave);
    const wrong = (reason: string) => `Look at “${sentence}.” ${reason}`;
    if (!move && !given) return wrong("The model doesn’t know this kind of sentence.");
    if (move && isPlaced(move[1]) && place(before, move[1]) === move.at(-1)) {
      return wrong(`${move[1]} is already in the ${move.at(-1)}. In this world, people only move to a new place.`);
    }
    if (taken && mentions(before, taken[2])) {
      const taker = before.map((each) => each.match(PATTERNS.took)).find((each) => each?.[2] === taken[2])![1];
      return wrong(`${taker} already took the ${taken[2]}. In this world, “took” can introduce each thing only once.`);
    }
    if (given) {
      const [, giver, thing, receiver] = given;
      if (giver === receiver) return wrong("In this world, people can only give things to someone else.");
      if (!mentions(before, thing)) return wrong(`Nobody has taken the ${thing} yet, so ${giver} can’t give it away.`);
      if (holder(before, thing) !== giver) return wrong(`${holder(before, thing)} has the ${thing}, so ${giver} can’t give it away.`);
      if (isPlaced(receiver) && place(before, receiver) !== place(before, giver)) {
        return wrong(`${giver} is in the ${place(before, giver)}, but ${receiver} is in the ${place(before, receiver)}. `
          + "In this world, people can only give things to someone in the same place.");
      }
    }
  }
  return undefined;
}

function split(text: string): string[] {
  return text.split(".").map((sentence) => sentence.trim()).filter((sentence) => sentence !== "");
}

function mentions(sentences: string[], word: string): boolean {
  return sentences.some((sentence) => sentence.split(" ").includes(word));
}

/** Looks back for the last time the thing changed hands. */
function holder(sentences: string[], thing: string): string {
  for (const sentence of sentences.toReversed()) {
    const taken = sentence.match(PATTERNS.took);
    if (taken?.[2] === thing) return taken[1];
    const given = sentence.match(PATTERNS.gave);
    if (given?.[2] === thing) return given[3];
  }
  throw new Error(`The story never says who has the ${thing}.`);
}

/** Looks back for the last time the person moved, or else for whoever they were with when they first appeared. */
function place(sentences: string[], person: string): string {
  for (let i = sentences.length - 1; i >= 0; i--) {
    const move = sentences[i].match(PATTERNS.went) ?? sentences[i].match(PATTERNS.took);
    if (move?.[1] === person) return move.at(-1)!;
    const given = sentences[i].match(PATTERNS.gave);
    if (given?.[3] === person) return place(sentences.slice(0, i), given[1]);
  }
  throw new Error(`The story never says where ${person} is.`);
}
