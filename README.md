# tiny-LLM
A real language model in less than 1,000 lines of code, and web pages that show high school students how it thinks. It is a
transformer, like the models behind large chatbots, but it is small enough to see through. It reads short stories about a tiny
world, and answers questions about them.

**Start with the lesson.** Run `npm run explore`, and open the address it prints. In about 30 minutes,
you'll be able to explain how the model finds its answers. You don't need to know any math or programming for it.
The other five pages each start with something to try, and end with a link to the next one.
The story you write there stays the same from page to page, until you close the browser tab.

The rest of this page tells the same story in more detail, for people who want to read the code.

## Try it

You need [Node](https://nodejs.org) 22.18 or newer. There is nothing else to install to run these.

```
npm run explore       # take the lesson, and watch and experiment on the trained model, in your browser
npm run world         # print some stories, and see how well lazy shortcuts do
npm run world 5       # the same, with different stories
npm run learning      # see how a nudge shrinks a mistake, and watch a very simple guesser learn
npm run transformer   # meet the untrained model, see attention at work, and watch it memorize ten stories
npm run score         # see how the trained model learned, what it scores, and what it gets wrong
npm run ask "Ann took the ball to the kitchen. Ann gave the ball to Bill. Where is the ball?"
npm run train         # train the model again from nothing, which takes about 50 minutes on 4 cores
npm run train more    # keep training the saved model, with 100,000 more stories
npm run train 5000    # a quick try-out, saved separately. This is too little practice to answer well
npm run experiments   # run the experiments on many stories again, which takes about 10 minutes on 4 cores
npm run build         # turn the lesson and the other pages into a website, in site/
npm test              # check the model, the explorer, and the 1,000-line limit
```

If you open the code in an editor, run `npm install` once. The programs run without it, but the editor needs it to
recognize Node's built-in names, such as `process`. It also lets you check the types with `npm run typecheck`.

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

So now it reads 300,000 randomly generated practice stories. A story can repeat by chance, but no practice story
can appear in the test set. Four choices help the model learn:

- **Six questions follow each practice story.** Most words in a story can't be predicted, because nobody knows who
  will move next. Answers can, so that is where there is most to learn. For the same reason, a wrong answer counts 20
  times as much as any other wrong word.
- **Practice stories have extra exercise in the hard part.** The writer chooses three possible things for each story.
  Not all of them have to appear. It also favors giving things away, so they change hands more often.
  Without this, the model gets stuck on a lazy shortcut: it names whoever took or got something last,
  even if you asked about something else. That is right about 80% of the time, so it is hard to unlearn. The test stories
  don't get this change.
- **The steps get smaller** toward the end, so that the model settles down.
- **Eight helpers share the work,** so that training uses several processor cores at once. This only saves time.

Here is the share of right answers on test stories. "Best lazy shortcut" is the best score of the simple tricks in
`support/shortcuts.ts`, which don't follow the story:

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

## Watch it think

Run `npm run explore`, open the address it prints, and pick "Follow a thought". Type a story, or press "New
story", and pick a question. The page runs the real trained model in your browser, not an imitation, and shows two things
for every word it reads:

- **Where the word looks.** The highlighter marks the earlier words it collects information from. You see one layer at a
  time, with its eight heads blended together or one by one.
- **What the model would guess next** if it had to stop after that layer. In the first story on the page, it favors the
  kitchen for two layers. In the third, it finds out that the ball is in the garden.

That is no lucky example. Here is how often the right answer is already on top, on 3,000 more test stories:

| | Where is Ann? | Who has the ball? | Where is the ball? |
|---|---|---|---|
| Before layer 1 | 13.0% | 0.0% | 12.4% |
| After layer 1 | 26.6% | 8.4% | 34.3% |
| After layer 2 | 96.7% | 98.0% | 53.8% |
| After layer 3 | 99.3% | 100.0% | 96.5% |
| After layer 4 | 99.3% | 100.0% | 97.5% |

After two layers, the model nearly always knows where people are and who has what. Finding a thing takes both, so that has
to wait for the third layer. Before that, it does barely better than the best lazy shortcut.

## See the network

The page "See the network" draws the whole model, from the word that goes in at the bottom to the scores that come out at
the top. It lights up with your story. Click any word to see its path:

- **Its row of 64 numbers** is everything the model knows at that word. You can watch the numbers change after every step.
- **The heads** each name the word they look at most. The busier a head is, the stronger its color.
- **The detectors** are the classic "neurons". You see which ones fire.

With about 110,000 weights, drawing every connection would give you a gray blur. So the big picture only shows the strongest
ones. Click a head, a detector or a next word to see all of its connections, and every one of its weights.

## Experiment on it

Seeing where a model looks is a clue to how it thinks. To test a clue, you have to change something and see what
happens. Three pages of `npm run explore` let you do that. Each one also shows what we found on many stories,
because a single example may be luck.

**Watch it learn.** Drag a slider to bring back the model as it was at any moment during training, and see its
scores as a table or as a line chart. It learns in stages:

| Stories practiced on | Proper sentences | Where is Ann? | Who has the ball? | Where is the ball? |
|---|---|---|---|---|
| 0 | 0% | 2.5% | 5.8% | 0.5% |
| 2,000 | 20% | 13.5% | 13.0% | 15.5% |
| 5,000 | 88% | 36.5% | 12.6% | 37.8% |
| 40,000 | 98% | 89.5% | 72.9% | 53.4% |
| 80,000 | 99% | 94.5% | 96.6% | 63.7% |
| 120,000 | 99% | 96.5% | 98.6% | 89.6% |

So grammar comes first, then the questions that take one step, and last the one that takes two.

**Do brain surgery.** Switch off any of the 32 heads, the small networks, or word order. The model can do without most of
them, one at a time. But some have a clear job. Here are the right answers on 1,200 test stories:

| | Where is Ann? | Who has the ball? | Where is the ball? |
|---|---|---|---|
| Nothing switched off | 99.0% | 100.0% | 97.4% |
| Without layer 1, head 2 | 49.8% | 93.4% | 51.0% |
| Without layer 3, head 8 | 98.8% | 100.0% | 80.7% |
| Without layer 3, head 3 | 99.0% | 100.0% | 95.8% |

The first of these heads lets a place look back at who went there. The second only matters for the question that takes
two steps. The third is a warning: the final "?" gives more of its attention to the right answer there than in any other
head, 62%, and yet the model hardly needs it.

Surgery can mislead you, too. Without layer 1, head 3, only 30% of the "who" answers are right. But if that head may keep
talking, as long as it always says the same, the "who" answers are back at 92% and "Where is the ball?" falls to 9%. So
that head matters, but we can't say what for. The other three findings hold for both kinds of surgery.

**Change the story.** Replace one name, and follow the news to the answer. To find out which word carries it, the
model reads the changed story, but at one word we put back what it was thinking when it read the original. If the old
answer returns, that word was carrying the news. On 576 changed stories, the news travels like this:

- **Where is Ann?** In layer 1, it moves from the name to the place in the same sentence. In layer 2, the "?" collects it.
- **Who has the ball?** In layer 1, it moves to the little word "to" in "took the ball to". Nobody told the model to keep
  notes there. In layer 2, the "?" collects it.
- **Where is the ball?** It moves to the place in layer 1, but then has to wait. The "?" only collects it in layer 3.

Why the wait? You might expect the "?" to find out who has the ball, and then where that person is. But the model does it the other
way around. In 144 more stories, someone gets a thing and then goes somewhere, and we changed who gets it. After layer 2, 98% of that news
is at the place they go to, and the "?" has none of it yet. There, a head of layer 2 spends 87% of its attention on the moment when that
person got the thing. So the *place* works out what was brought there, before the question is even asked. In layer 3, the "?" only has to
find the right place.

## The lesson

"Take the lesson" leads through all of this in ten steps, from words to an answer. Students make a guess before each discovery. A wrong
guess gets a hint, the right one gets a reason for every answer, and someone who is stuck can ask for the explanation. Two steps ask for a
prediction instead, which an experiment then tests. At the end, they explain in their own words how the model finds the
ball, and check their explanation against ours. One step compares it with a large chatbot. What they write stays in their browser, but
they can copy it and give it to their teacher.

To change what the lesson says, edit `explorer/lesson.html`. If you change a claim about the model, `tests/explorer/lesson.test.ts` should check it.

Every picture, in the lesson and on the other pages, has a "See the code" link to the lines behind it.

## Put it on the web

`npm run build` turns the pages into a plain website in `site/`, which any web server can show. To publish it with GitHub Pages:

1. On GitHub, open Settings, then Pages, and choose "GitHub Actions" as the source. You only have to do this once.
2. Open Actions, pick "Publish the website", and press "Run workflow".

That is also how you publish a new version. It never happens by itself, and only if all the tests pass.

## The saved model

Training is slow, but it only has to happen once. The trained model is saved in `trained/`, and every program that needs
it opens it from there. The folder belongs in the repository, so that others can use the model without training it.

You can also keep training the saved model with `npm run train more`. It reads more stories, takes smaller steps, and adds
the result to `trained/`. From then on, the other programs use that one. The older snapshots stay. Run
`npm run experiments` afterward, because what we found out about the old model may not hold for the new one.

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
10. `model/recorder.ts`: keeps what happens inside the model while it reads, so that we can watch.
11. `model/training.ts`: the training loop.
12. `model/team.ts`: shares the work of training among several processor cores.
13. `model/scorecard.ts`: the share of right answers for each kind of question.
14. `model/snapshot.ts`: packs a whole model into text, and opens it again.

The `trained/` folder holds the trained model, with snapshots from along the way that show how it learned.
It also holds `findings.json`, with what the experiments found.

The `explorer/` folder has the web pages. Each page has a program of its own: `lesson.ts`, `main.ts` (for `follow.html`), `network.ts`,
`learn.ts`, `surgery.ts` and `swap.ts`. `index.html` only leads to the lesson. The ideas behind them are in small files that don't draw anything:

- `thought.ts` picks the numbers for one moment out of a recording.
- `activity.ts` works out what every head, detector and connection does at one word.
- `grammar.ts` judges the sentences that the model writes.
- `parts.ts` switches parts of the model off.
- `news.ts` changes a name and finds out which words carry the news.
- `findings.ts` says what we measured, and `demos/experiments.ts` measures it.
- `notes.ts` remembers what a student did in the lesson.
- `session.ts` remembers your story, and the word and layer you selected, from page to page.
- `rules.ts` has the rules of the tiny world in words, for the lesson and the other pages.
- `excerpt.ts` finds a piece of the code by its name, for "See the code".

`welcome.ts` points newcomers to the lesson. The other files draw parts of the pages. `serve.ts` hands everything to your browser, and `build.ts` makes the website.

The `tests/` folder mirrors what it checks:

- `tests/model/` checks the stories, the math, training and predictions. The saved model must get at least 95% right
  on each kind of question.
- `tests/explorer/` checks the pages, lesson, experiments and website build.
- `tests/project/` checks that all of `model/` together stays under 1,000 lines, including comments and blank lines,
  and uses no external libraries.

The `demos/` folder has programs that show each part working. The `support/` folder holds code shared with the tests:
an independent story checker, the lazy shortcuts, the slope checker, the simple next-word guesser, an attention head
set by hand, and the memorizing exam. The explorer also uses the story checker.
