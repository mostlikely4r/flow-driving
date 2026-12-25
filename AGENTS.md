# Flow Driving

A traffic driving game on Dutch roads about being part of traffic, not racing through it. JavaScript,
Three.js, Vite. `README.md` explains what is simulated and how to run each tool;
`docs/vision.md` holds the vision, the pillars (Authentic, Readable traffic, Calm, Present), how items are
scored and the milestones; `BACKLOG.md` holds every feature by ID, in the vibeview format
(`~/Desktop/vibeview/FORMAT.md`). Read the pillars before proposing anything.

## Commands

- `npm run dev`: play locally. `npm run build`: production build.
- No unit-test script. The checks are the headless tools in `tools/`, each an npm script:
  `simtest`, `personas`, `scenario <name>`, `moments`, `bottest`, `worldtest`, `playtest`, and
  others listed in the README. `playtest` drives minutes of traffic per seed and is a long run.
- Human drive journals in `playtests/human/` are local: they are the user's design history and
  calibration set, git ignores them, never delete or rewrite them.
<!-- vibeview:commands start -->
- **Project files:** `QUEUE.md` (the order tasks go to agents), `BACKLOG.md` (the pool of ideas
  and features), `INBOX.md` (quick notes) and `PLAY.md` (what waits for the user to try) are
  plain markdown, edited by hand or from the vibeview page. Format and agent rules:
  `~/Desktop/vibeview/FORMAT.md`; check a file with `node ~/Desktop/vibeview/scripts/check.ts
  <file>`, see what your model may take with `... check.ts --pick QUEUE.md`, and what can run in
  each lane with `... check.ts --ready QUEUE.md`.
<!-- vibeview:commands end -->

## Sessions

- Talk and small changes (under about 3 turns to explain, 1–2 files): build in the same thread.
- Longer design debates, or a mind changed mid-chat: `/spec` writes the plan, then `/build`
  it in a fresh thread, so rejected ideas don't leak into the code.
- `/next` takes the top task from `QUEUE.md` and runs the flow for its stage (spec, build,
  test, other).
- The commands are Markdown in `.claude/commands/`; `.pi/settings.json` loads that directory, so
  pi exposes them too. The same files are used in the user's other projects; what differs per
  project lives in the Workflow section below. Their source is `~/Desktop/vibeview/prompts/`:
  change them there and run `node scripts/sync-prompts.ts` in vibeview; never edit a copy here.

## Workflow

Read by `/spec` and `/build`.

- **Plans:** `docs/specs/<ID>-<name>.md`, with the BACKLOG feature ID when there is one (for
  example `F-37-slice-2`). Style: `docs/F-37-slice-2.md` (goal and non-goals, baseline, then
  numbered steps). The plan names its BACKLOG item, and the item's `plan:` field links to the
  plan.
- **Private:** nothing.
- **Quick check:** `npm run build`, plus the one headless tool closest to the change (`simtest`
  for the traffic model, `personas` for archetypes, `moments` for detectors, `bottest` for the
  bot).
- **Full check:** `npm run build`, `npm run simtest`, `npm run personas`, `npm run moments`,
  `npm run bottest`, `npm run worldtest` and `npm run junction`. Note in the plan how long they took the first time, so
  this list can be trimmed.
- **A video on the play item:** a build with something to see in motion gets a clip once it is committed:
  `node tools/clip.js <scenario|drive> 25 cockpit off --reel=<name>` (the light and the place: README), and
  `- demo: <name>` on its play item, so the user sees it on the phone. Look at stills before you hand it over. If it
  fails, say so in the reply; it never holds up the build.
- **Background only:** `npm run playtest` runs and other multi-minute drives, with output to a log.
- **Review also against:** the pillars in `docs/vision.md`.

- **Done also means:** the BACKLOG item's `status:` field is updated (`built`, or `building`
  while slices remain) and its text gets a line on what was built, in its usual style.
- **Human drives guide, they don't gate:** a plan may suggest a drive or scenario to try, but
  never waits on one. The headless checks and a quick look at the scenario are enough to close an
  item. When the user drives and brings a journal or report, that starts a new session.
<!-- vibeview:workflow start -->
- **Queue and inbox:** `QUEUE.md` is the order tasks go to agents (top is next), each in a tier
  (`who:`) and able to run once its `after:` entries are built and played; `BACKLOG.md` holds
  the pool of ideas and features; `INBOX.md` holds quick notes the user sent from the vibeview
  page; `PLAY.md` lists what waits for the user to try. When the user asks what is open or what's
  next, read all four, but `QUEUE.md` and `PLAY.md` only down to `## Done` / `## Passed`: the
  finished entries are history. Then follow `~/Desktop/vibeview/FORMAT.md` for the format and for
  triaging notes with the user. Triage one note at a time, with the user: fix it now, queue it,
  backlog it or drop it; delete the note in the same change, and name the id it became in the
  commit message (`inbox: I-3 → F-41`) — or in the handoff, where the operator owns commits.
- **Claim and land:** `node ~/Desktop/vibeview/scripts/land.ts claim Q-<n>` claims a queue entry on the
  main branch, and `land.ts` alone lands a worktree's committed work there; threads take turns. Use
  them instead of doing either by hand, and land finished work yourself: nobody may come back to
  merge it. An entry already `in progress` is another thread's: go past it without mentioning it.
  `check.ts --ready` prints `unlanded:` for a branch whose queue work never reached the main branch.
- **Review:** `/build`'s review runs on pi, with read-only tools, before you commit. From the
  repo, name the plan, the checks you ran and every file you touched, in any repo:

      node ~/Desktop/vibeview/scripts/review.ts --plan <plan> --checks "<what ran>" <files>

  It takes a few minutes: run it in the background with its output in a log. If its first model
  fails, it goes on to the backup by itself: mention that in one line, and never wait for a fix
  or try one. What this project wants judged besides the plan and this file is under **Review also
  against**, if it has that line.
- **Heavy checks:** run a full test suite, or any check over about a minute, as `node
  ~/Desktop/vibeview/scripts/heavy.ts <command>`, in the background with its output in a log: one runs
  at a time on this PC and the rest wait, so threads don't slow each other into timeouts.
- **A commit, push or tool call the guard stops** (`scripts/guard.ts` in vibeview) broke a rule without
  exceptions: do what it says instead. `GUARD_OK=1` is only for what the user asked for in so many words.
- **Build notes:** never go in `AGENTS.md`; how a thing works now goes where the project's
  `AGENTS.md` says (a file per area, read on demand). It stays under 16 KB.
- **Shared files:** the commands in `.claude/commands/` and this block come from
  `~/Desktop/vibeview`. The full check must leave
  `node ~/Desktop/vibeview/scripts/sync-prompts.ts --check` clean (exits 1 on a drifted prompt or
  block); fix the drift in vibeview, never in the copy here.
<!-- vibeview:workflow end -->
- **Commits:** the agent commits. Once a change is finished and the full check passes, commit it
  without asking, one commit per plan step or change, message as in the history
  ("Proefrit slice 2 P3: ... (F-37)"). Don't commit when checks fail, work is half done, or a
  decision from the user is pending. Never push without asking.
