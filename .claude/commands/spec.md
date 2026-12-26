---
description: Write what we agreed in this thread into a plan, ready to build in a fresh thread
argument-hint: "[short name, e.g. turret]"
---

Write the design we agreed in this thread to a plan named after `$ARGUMENTS` (pick a short name if
none is given). Where plans live, how they are named and which one to copy the style of is in the
Workflow section of `AGENTS.md`. If a plan for this already exists, update that one. Don't write
code.

## Ask first

Before you write, ask the user **one question** with two parts, and wait for the answer:

- **Who builds.** Your suggestion per slice, DeepSeek (`cheap`) or Opus (`strong`), each with its
  reason by the rule below, and the budgets in one line: `curl -s http://127.0.0.1:4870/api/budgets`
  (the port is `port` in `~/Desktop/vibeview/vibeview.config.json`; `leftToday` is % of the whole
  week or month; no answer: say you couldn't see them). The choices:
  as suggested; all DeepSeek, saying what the plan needs extra for that; all Opus.
- **Extras.** Two to four small things the user didn't ask for that would make this better, one line
  each, to strike. What stays becomes numbered requirements marked *extra*; what is struck is left
  out of the plan.

The rule: a build is `cheap` unless one of these is true.

- a mistake is costly and the checks would not show it (save formats, logins, scripts every
  project uses);
- it is graphics, or judged by eye or ear while building, and no mockup can stand in;
- the cause or the design is still unknown, so the work is finding out.

"It touches the core" and "it is big" are not reasons: write the plan more precisely, or cut smaller
slices.

## The plan

- Follow the style of the example plan: date, why, the picture, then what to build as numbered
  steps.
- Only what was decided. Leave out options we rejected, and don't mention them except under a
  short "Not doing" list if a fresh reader might reintroduce them.
- Mark the user's own calls *decided*; mark my proposals as such.
- Say where each premise comes from: the user's own use or play, a log or measurement, or a guess.
  If the plan rests on a guess, make step 1 the smallest version the user can try, and write
  "stop here for the user to try" after it. Each such stop says whether the answer changes the
  next slice ("the answer changes what comes next") or not; only then does its play item block.
- Make it self-contained: someone with no access to this chat must be able to build from it.
  Name the files and systems it touches, the rules, edge cases, and how we'll know it works.
- "How we'll know" has the checks (tests, probes, runs) and a **Try it** line: what the user does,
  in a few minutes, to see it working: where to go, what to press, what to expect.
- End with **Needs first** (anything this depends on that may not be built yet; check that it
  exists) and **Not in this build** (open items left for later), so the build doesn't guess.
- Keep out anything `AGENTS.md` says must stay private, or ask first.

A slice for `cheap` is built by a model that wasn't here and won't guess well. It must have:

- no open decisions;
- the files and functions by name, with existing code to copy from;
- a mockup file (`mockups/<name>.html`, with sizes and states) for anything visible. Make it now, with
  the plan: it is the one file besides the plan you write;
- numbered requirements, each with the check that proves it;
- what not to touch, and when to stop and ask;
- a size that lets a thread build it after reading about 30k tokens (plan, code and docs together).
  Cut larger work into more slices: they only save when the next thread has little to read again.

## The queue

If the project has a `QUEUE.md` (format: `~/Desktop/vibeview/FORMAT.md`):

- When you start, claim the queue entry for this work, if there is one and this thread hasn't yet:
  `node ~/Desktop/vibeview/scripts/land.ts claim <id>`.
- When the plan is saved, move that entry to the top of `## Done` (`state: done`,
  `done: <YYYY-MM-DD>`), and add a `build` entry for the same work at the top of the queue, with
  `plan:` set to the plan path (and `backlog:` if it has an item).
- If the plan has a step that says "stop here for the user to try", queue **one build entry per
  slice** instead: the steps up to and including each stop are one slice, and the rest is the
  last. Each entry has the same `plan:`, a title that names its steps ("Clouds, steps 1–2"), and
  every slice after the first gets `after:` on the slice before it, so it waits until that one is
  built and played. Slices cut for size, without a stop, are separate entries in the same way.
- Give each build entry the tier the user chose, `who:` (`cheap`: any model may build it, DeepSeek
  does by default; `strong`: Opus only), with the reason in one line of the entry's notes: for
  `strong`, which part of the rule ("cheap: well specified, the tests cover it" / "strong: changes
  the save format, and no test loads an old save"), or "the user's choice" if they went against it.
- If this work builds on another spec's build that isn't done or played yet, give the first
  slice `after:` on that build entry too.
- Give the backlog item `status: specced` and `plan: <path>`.

Save the plan, and commit it (with its mockup) if `AGENTS.md` says the agent commits, with the queue and backlog
changes in the same commit. In a worktree, land it: `node ~/Desktop/vibeview/scripts/land.ts`. Reply with its path and the line to start the build,
`/build <path>`, to paste into a new thread.
