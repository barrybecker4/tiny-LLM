# tiny-LLM
Build a real LLM with less than 1000 lines of code, and then run it and visualize it for educational purposes.

## The tiny world

Our model will learn from short stories like this one, written by a program:

> Ann took the ball to the kitchen. Ann gave the ball to Bob. Bob went to the garden. Where is the ball? **garden**

The world has 8 people, 8 places, 8 things, and only three things that can happen:

- **went**: someone moves to a new place, and everything they hold moves with them.
- **took**: someone picks up a thing nobody has yet and carries it to a new place.
- **gave**: someone hands a thing to a person who is with them. Someone the story hasn't placed yet turns out to be there.

The program keeps track of what is true, so every question comes with the right answer.

## How it learns

A model is a big pile of adjustable numbers, and it starts out with random ones. To learn, it guesses the next word
of a story and measures how surprised it was by the real one. Then it works backward through its own calculation to
find each number's **slope**: would raising this number make the mistake bigger or smaller, and by how much? Finally,
it nudges every number a little in the direction that shrinks the mistake. Then it does that again, thousands of times.

## How it looks back

Our model is a **transformer**, the same kind of machine that large chatbots are built from. Its main trick is
**attention**. Every word asks a question of the words before it, such as "is one of you a place?", and collects
information from those that match best. Nobody writes those questions. The model finds useful ones as it learns.

Attention sees a pile of words, not a line of them. To attention alone, "Ann gave the ball to Bob" and "Bob gave the
ball to Ann" are the same words. So we add word order on purpose, by giving each position its own row of numbers.

The model has 2 layers of this and about 108,000 adjustable numbers. It only ever guesses one next word. To write more,
it adds its guess to the text and guesses again.

## Try it

You need [Node](https://nodejs.org) 22.18 or newer. There is nothing else to install to run these.

```
npm run world         # print some stories, and see how well lazy shortcuts do
npm run world 5       # the same, with different stories
npm run learning      # see how a nudge shrinks a mistake, and watch a very simple guesser learn
npm run transformer   # meet the untrained model, see attention at work, and watch it memorize ten stories
npm test              # check that every answer and every slope is right, and that the model can memorize
```

If you open the code in an editor, run `npm install` once. The programs run without it, but the editor needs it to
recognize Node's built-in names, such as `process`. It also lets you check the types with `npm run typecheck`.

## Where things are

Everything that counts toward the 1,000 lines is in `model/`, which uses no libraries. Read it in this order:

1. `model/world.ts`: who exists, what can happen, and what is true afterward.
2. `model/stories.ts`: writes random stories and questions, and keeps test stories separate from practice stories.
3. `model/words.ts`: turns words into numbers and back.
4. `model/random.ts`: random choices that can be repeated exactly.
5. `model/grid.ts`: grids of numbers that remember how they were calculated, so we can work backward from a mistake.
6. `model/operations.ts`: everything the model can do with grids, and how to work backward through each one.
7. `model/learner.ts`: nudges the numbers to shrink the mistake.
8. `model/transformer.ts`: the model itself, from words to a score for every possible next word.
9. `model/writer.ts`: writes text and answers questions, one word at a time.

The `tests/` folder has a separate checker that works out each answer again from the text alone, and the lazy
shortcuts that a real understanding has to beat. It also checks every slope by really making the nudge, and has the
simple next-word guesser, an attention head set by hand, and the memorizing exam. The `demos/` folder has programs that
show each part working.
