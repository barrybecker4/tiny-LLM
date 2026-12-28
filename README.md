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

## Try it

You need [Node](https://nodejs.org) 22.18 or newer. There is nothing else to install to run these.

```
npm run world      # print some stories, and see how well lazy shortcuts do
npm run world 5    # the same, with different stories
npm test           # check that every answer is right
```

If you open the code in an editor, run `npm install` once. The programs run without it, but the editor needs it to
recognize Node's built-in names, such as `process`. It also lets you check the types with `npm run typecheck`.

## Where things are

Everything that counts toward the 1,000 lines is in `model/`, which uses no libraries. Read it in this order:

1. `model/world.ts`: who exists, what can happen, and what is true afterwards.
2. `model/stories.ts`: writes random stories and questions, and keeps test stories separate from practice stories.
3. `model/words.ts`: turns words into numbers and back.
4. `model/random.ts`: random choices that can be repeated exactly.

The `tests/` folder has a separate checker that works out each answer again from the text alone, and the lazy
shortcuts that a real understanding has to beat. The `demos/` folder has programs that show each part working.
