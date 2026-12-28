# tiny-LLM
Build a real LLM with less than 1000 lines of code, and then run it and visualize it for educational purposes.

## The tiny world

Our model will learn from short stories like this one, written by a program:

> Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball? **garden**

The world has 10 people, 8 places, 8 things, and only three things that can happen:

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

Attention sees a pile of words, not a line of them. To attention alone, "Ann gave the ball to Bill" and "Bill gave the
ball to Ann" are the same words. So we add word order on purpose, in two ways. Each position gets its own row of
numbers, and for most attention heads, words fade the further back they are. In a story, the latest news is what counts.

The model has 4 layers with 8 attention heads each, and about 110,000 adjustable numbers. It needs several layers
because finding the ball takes several steps, such as finding out who has it before looking for that person. It only
ever guesses one next word. To write more, it adds its guess to the text and guesses again.

## How we know it understands

A model can do well by **memorizing** its practice stories, or by **generalizing**: working out rules that hold for any
story. To tell which, we test it only on stories it never practiced on. In `npm run transformer`, the model learns ten
stories by heart and gets every question about them right, but almost none about new ones.

So now it reads 300,000 different stories, each only once. Four choices make that work:

- **Six questions follow each practice story.** Most words in a story can't be predicted, because nobody knows who
  will move next. Answers can, so that is where there is most to learn. For the same reason, a wrong answer counts 20
  times as much as any other wrong word.
- **Practice stories have extra exercise in the hard part.** There are always three things to keep apart, and they change
  hands more often. Without this, the model gets stuck on a lazy shortcut: it names whoever took or got something last,
  even if you asked about something else. That is right about 80% of the time, so it is hard to unlearn. The test stories
  don't get this change.
- **The steps get smaller** toward the end, so that the model settles down.
- **Eight helpers share the work,** so that training uses several processor cores at once. This only saves time.

Here is the share of right answers on test stories. "Best lazy shortcut" is the best score of the simple tricks in
`tests/shortcuts.ts`, which don't follow the story:

| | Where is Ann? | Who has the ball? | Where is the ball? |
|---|---|---|---|
| Before training | 2.5% | 5.8% | 0.5% |
| After 40,000 stories | 89.5% | 72.9% | 53.4% |
| After 300,000 stories | 99.5% | 100.0% | 97.3% |
| Best lazy shortcut | 89.2% | 100.0% | 51.6% |

The first two rows come from 600 test stories, and the others from 3,000. The last question is the one that proves
something: no shortcut gets much more than half of those right. The model also scores about the same on new stories from
the practice side of the split, so it isn't leaning on stories it remembers. It does still make mistakes.
`npm run score` shows some.

## The saved model

Training is slow, but it only has to happen once. The trained model is saved in `trained/`, and every program that needs
it opens it from there. The folder belongs in the repository, so that others can use the model without training it.

You can also keep training the saved model with `npm run train more`. It reads new stories, takes smaller steps, and adds
the result to `trained/`. From then on, the other programs use that one. The older snapshots stay.

## Try it

You need [Node](https://nodejs.org) 22.18 or newer. There is nothing else to install to run these.

```
npm run world         # print some stories, and see how well lazy shortcuts do
npm run world 5       # the same, with different stories
npm run learning      # see how a nudge shrinks a mistake, and watch a very simple guesser learn
npm run transformer   # meet the untrained model, see attention at work, and watch it memorize ten stories
npm run score         # see how the trained model learned, what it scores, and what it gets wrong
npm run ask "Ann took the ball to the kitchen. Ann gave the ball to Bill. Where is the ball?"
npm run train         # train the model again from nothing, which takes about 50 minutes on 4 cores
npm run train more    # keep training the saved model, with 100,000 more stories
npm run train 5000    # a quick try-out, saved separately. This is too little practice to answer well
npm test              # check that every answer and every slope is right, and that the trained model scores at least 95%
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
10. `model/training.ts`: the training loop.
11. `model/team.ts`: shares the work of training among several processor cores.
12. `model/scorecard.ts`: the share of right answers for each kind of question.
13. `model/snapshot.ts`: packs a whole model into text, and opens it again.

The `trained/` folder holds the trained model, with snapshots from along the way that show how it learned.

The `tests/` folder has a separate checker that works out each answer again from the text alone, and the lazy
shortcuts that a real understanding has to beat. It also checks every slope by really making the nudge, and has the
simple next-word guesser, an attention head set by hand, and the memorizing exam. The `demos/` folder has programs that
show each part working.
