---
description: Take the next task from QUEUE.md and run it
argument-hint: "[queue id (Q-12) or tier (me, pair, cheap, strong); default: the lane your model runs in]"
---

Read `QUEUE.md` (format and agent rules: `~/Desktop/vibeview/FORMAT.md`) and the Workflow section
of `AGENTS.md`. If there is no `QUEUE.md`, say so and stop. Then take what is yours:

    node ~/Desktop/vibeview/scripts/land.ts claim --or-cheap

`--or-cheap` is only for a run without an argument: leave it out when the user named a tier or an id.
It lets a `strong` model whose own lane has nothing that can run take a `cheap` entry, if Claude has
room today. On a `cheap` model it does nothing. The script decides that and says so: on the
`claimed:` line after a crossing (say it to the user in one line), or as `not crossed to cheap:` and
why.

It picks the entry and claims it in one go, landed on the main branch, so no other thread can take
the same one.

Your lane is the model's, not your guess: the script reads `PI_MODEL` and the `modelTiers` map in
`~/Desktop/vibeview/vibeview.config.json` (`cheap` or `strong`; `me` and `pair` are the user's
hours, with you alongside). It prints one `claimed:` line, then the entries it passed over as another
lane's, and the ones in your lane that wait (`after:`) and on what. If there is nothing to take it
prints `Not claimed:` and why.

`PI_MODEL` is set by Pi's own shell tools (Pi Pocket's shell does not set it). Inside Pi Pocket
the pick reads the model from Pi Pocket's config (`$PI_POCKET_DIR/config.json`:
`lastModel.modelId`, or else `defaultModel.modelId`). If that model is not the one you were given
(a conversation can run on another), pass `--as=<tier>` to claim in the right lane. In a Pi shell
`echo "$PI_PROVIDER/$PI_MODEL"` shows your model.

Under Claude Code (no `PI_MODEL`, no `PI_POCKET_DIR`), the lane still comes from your own model:
match your model id (from your system prompt, e.g. `claude-opus-…`) against the `modelTiers` keys
(`opus` → `strong`) and run the claim with `--as=<that tier> --or-cheap`. Only when no key matches is
your lane unknown.

The `claimed:` line is your task. The rest are rules for when that isn't the whole answer:

- `$ARGUMENTS` names a queue id: take that one, whatever its lane — say which lane it is. If it
  waits (`check.ts --ready QUEUE.md`), say on what and ask before going ahead. Then
  `land.ts claim <id>`; if that one is already claimed, say so and stop.
- `$ARGUMENTS` names a tier: take that lane for this run instead (`--as=<tier>`,
  without `--or-cheap`).
- **Don't pick up an entry from another lane on your own** — that is how a cheap model starts a
  strong build the user meant for Opus. The one crossing is the script's own, with `--or-cheap`. If
  nothing was claimed, name the top entry in each
  other lane in one line and stop; the user says `/next strong` or `/next Q-16` to cross.
- If the `Not claimed:` line says your model has no lane, say so in one line and ask which lane to use
  (or add the model to `modelTiers`, one line in `vibeview.config.json`).
- **An entry that is already `in progress` belongs to another thread.** The claim goes past it to the
  next one: don't mention it and don't ask about it. Name it only when it is the reason there is
  nothing to take.
- An `unlanded:` line is finished or started work on a branch that was never merged (the claim
  already passes its entries over). Say it first, in one line, and offer to merge the branch;
  entries that wait on it stay waiting until it lands.

If you passed over entries because they wait, name them in one line ("skipped Q-31, waits on Q-11
(play P-4)"). If nothing can run, say what everything waits on and stop. Never edit another lane's
entry to make it takeable.

Say in a few lines what it is: id, title, stage, tier, its notes, the backlog item and plan it
points at. If `INBOX.md` has notes waiting, or `PLAY.md` has open play items, add one line for
each with how many, and leave them unless the user asks. If you won't do the entry after all, give
it back with `land.ts drop <id>`. Then run the flow for its stage:

- **spec:** read the backlog item, the notes and any plan or earlier slice it names. Talk the
  design through with the user: say what you'd propose and ask what's needed to decide. Don't
  write the plan until the user agrees; then write it as `/spec` does
  (`.claude/commands/spec.md`), which also moves this entry to Done and queues the build.
- **build:** build the entry's `plan:` as `/build` does (`.claude/commands/build.md`). If the
  entry has no plan, say so and ask whether to spec it first. Builds are best in a fresh thread:
  if this thread already holds a long discussion, give the `/build <path>` line instead.
- **test:** (older entries; new human tests are play items) tell the user how to try it: the
  plan's **Try it** line, or what the notes say. When they report back, mark the entry done (with
  their OK). Turn what they found into queue entries or inbox notes, as they decide.
- **other:** do what the entry describes, under the project's usual rules, and mark it done when
  finished.

Queue and backlog changes go in the same commit as the work, under the commit rule in
`AGENTS.md`; the claim is the one queue change committed on its own.
