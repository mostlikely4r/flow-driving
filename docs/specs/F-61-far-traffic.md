# F-61: far traffic, jams born kilometres ahead

Status: specced 2026-12-24. Two slices; stop after slice 1 for the user to try.

## Why

A jam you drive into was usually started a while ago, kilometres further on, by something that has long cleared.
Today traffic exists only from 900 m behind you to 1,500 m ahead, so that cannot happen.

- *Decided (user, 2026-12-24):* a **rush hour**. You choose Quiet, Normal or Rush hour, and Normal stays as it is
  today.
- *Decided (user, 2026-12-24):* you learn about a jam ahead from **road signs and a navigation system** in the car.
- *Decided earlier (F-61):* there is no knob for how many jams. They come from how busy it is, junctions and closures.
- *Decided earlier (F-30):* every road is open at both ends. No fixed set of cars goes round.

Where the premises come from:

| Premise | Source |
|---|---|
| At the usual density of 10 a closure leaves almost no jam | rough model, below |
| 18 of the user's 22 saved drives ran at that default | the headers in `playtests/human/` |
| Capacity, discharge and wave speed | `npm run jams` (F-22), in the F-61 backlog entry |
| A jam handed over at the window's edge looks like one that formed there | **a guess**, and the main risk; slice 1 stops for a try |
| Drawing about 400 cars in a jam fits the frame time | **a guess**; step 3 measures it |

Everything not marked *decided* is a proposal: the builder may change numbers and names if a measurement or a look
says so, and notes why here.

## The picture

You leave in rush hour. It is busy but it flows. After a few kilometres a board over the road says **FILE 4 KM, OVER
6 KM**, and the map in your dash has a red piece further up. You drive on. Then the matrix signs show 70, then 50, and brake
lights come towards you over the rise. You crawl for a few minutes. Then it loosens from the front, everyone pulls
away, and there is nothing there: no closure, no accident. What caused it was cleared a quarter of an hour ago, three
kilometres further on.

## Baseline

1. **Window:** `maintain` in `src/traffic.js` keeps a number of cars ahead and behind, from `density` times slow waves
   along the road (`densityFactor`). Cars that leave the window are removed.
2. **Closures** in free play are drawn at random just past the window (`updateClosures` in `src/session.js`).
3. **Matrix signs** (`src/msi.js`) react to cars inside the window only.
4. **There is no text board and no navigation.** The dash has one screen, behind the wheel (`dashCanvas` in
   `src/main.js`).

**Numbers to run on** (F-22, limit 100, mixed traffic, per lane): capacity 2,150 cars an hour at 28 per km; a queue
empties at 1,650 an hour; its front moves back at about 17 km/h; a 3 → 2 closure passes about 42 cars a minute in all.

**The rough model** (2026-12-24, scratch script, not in the repo): 60 km, 3 lanes, 250 m cells, 5 s steps, one closure for
30 minutes.

| Density setting | Cars an hour per lane | Queue when it reopens | 30 min later |
|---|---|---|---|
| 10 | 885 | 0.25 km | gone |
| 14 | 1,203 | 2.25 km | gone |
| 18 | 1,499 | 4 km | gone (after 24 min) |
| 20 | 1,640 | 5 km | 2.25 km long, 7–9 km before the closure |
| 24 | 1,905 | 7 km | 6.5 km long, 7–13 km before the closure |

What it taught:

- **The front only moves back if the outflow depends on how dense the queue is.** With a fixed 1,650 out of any queue,
  the jam stays stuck where the closure was. Letting the outflow fall in a straight line from 2,150 at 28 per km to
  1,650 at 100 per km makes the front move back at 12–16 km/h.
- **On-ramps alone made no jam**, even at 26 with 15% ripple. So closures are the cause. Do not promise ghost jams.
- **Cost is nothing:** 10 hours of 60 km in about 50 ms.
- Separately, the near traffic with 350–410 cars takes 1.5–1.7 ms a step, headless.
- **A queue cannot be filled at any density you like.** Trying to place 100 cars per km per lane at 14 km/h, `insertAt`
  took fewer than half. Density and speed have to match what the drivers themselves would keep.

## Rules

- **Quiet and Normal do not change.** In those, the far layer does not exist: no extra random draws, and every tool's
  baseline stays identical.
- **The cars around you are the truth.** Inside the window the far layer copies the near traffic, never the reverse.
- **Nothing appears or vanishes in sight**, and no car is pushed: the far layer only sets what comes in at the edges.
- **Same seed, same jams.** Own seeded generator, no `Math.random`.
- **Never tune the number of jams.** If rush hour has too many or too few, change its causes (how often and how long lanes are
  closed) or how busy it is.
- The game never says why a jam was there. That is for the tool.

## Slice 1: rush hour, and a jam that comes to you

### Step 1. The far layer

New file `src/farTraffic.js`, no Three.js: the road as cells of 250 m, each holding a number of cars, in steps of 5 s.

- It covers your carriageway from about 10 km behind you to 40 km ahead and moves along with you.
- What a cell sends on follows the numbers above, with the falling outflow. What a cell can take in falls as it fills.
- **Demand:** in rush hour about 18–20 cars per km per lane, with slow swings of about 15% over 10–20 minutes, so some
  stretches are busier than others.
- **Junctions** (`junctionsNear`): the on-ramp adds cars, the exit takes its share, with the values the near traffic uses.
- **Closures** belong to the far layer in rush hour: place, lane, start time and length of 10–30 minutes, from the seed.
  `updateClosures` then takes them from here and draws none of its own. One that lies in your window is a real closure
  with its cones and signs. One that ends while you can see it opens only once it is out of sight.
- **Splits (F-30):** the branch you do not take is a drain with its share of the traffic. Once you have chosen, the road ahead
  is that branch's own cells, already run in with its number of lanes.
- **Every stretch has a past:** run the model for 2 hours before the drive starts, and new road the same way.
- **Where you start:** pick the moment in that past when the nearest tail is 4–8 km ahead of you, so a short drive meets
  something. The jam itself is not made up. If the seed has none, start anyway.
- In rain, capacity and outflow are 10% lower.
- It can list its jams: tail, front, length, extra minutes, and the closure that caused each one.

### Step 2. The tool

`tools/far.js` (`npm run far`), under a minute: the far layer alone, for several seeds. It writes a picture of
position against time, coloured by speed, with each jam's cause marked, and checks:

- cars in minus cars out equals the change in cars on the road;
- after a closure clears, the front moves back at 12–20 km/h and the outflow is 1,500–1,900 an hour per lane;
- how much of a 20-minute rush hour drive is spent in a jam, and how many drives meet none. Reported, with no pass or fail.

### Step 3. Joining it to the traffic around you

In `src/traffic.js` and `src/session.js`, only when there is a far layer:

- **Ahead, moving on:** the new stretch that comes into the window is filled with cars at the density and speed of its
  cell. Pick pairs of density and speed that the near traffic really holds: measure them once with `npm run jams` and keep
  them as a small table.
- **Ahead, standing:** the front car of each lane follows an unseen car beyond the edge that drives at the far cell's speed.
  So a queue can hold cars back or let them go.
- **Behind:** cars come in at the rate the far layer sends, not to reach a count. If the queue reaches past the edge, they
  come in at queue speed.
- **Inside:** cells in the window take the near traffic's density and flow, averaged over about 30 s.
- `densityFactor` plays no part in rush hour. The on-ramps and exits in the window keep working as they do now.
- **Check the cost** with a full queue in the window, about 400 cars: at most 1,500 draw calls and 2.0 M triangles a frame.
  If frames get long, look first at mirrors and cars over 600 m away.

### Step 4. The choice, and a scenario

- **Menu:** *Traffic: Quiet / Normal / Rush hour*, at the top beside Time of day, saved like the others. Quiet is density 6.
  Normal uses the density slider as it is today, so saved settings keep working. Changing it takes effect on a new drive.
- **Rush hour is just as busy at dusk and at night**, so you can have a wet, dark one. The lower evening traffic
  of today applies to Quiet and Normal only.
- `?scenario=farjam`: rush hour with a fixed seed. A closure has just cleared about 6 km ahead, and the queue's tail reaches
  you within about three minutes. It works headless too (`npm run scenario farjam`).

**Stop here for the user to try.** The answer does not change what slice 2 shows, so its play item does not block. If the
jam feels wrong, fix that first.

## Slice 2: hearing about it ahead of time

### Step 5. The text board

- A dark board with amber letters on its own gantry, every 4–6 km, before a junction where there is one. Never at a
  split, a bridge, a matrix gantry or an ANWB board.
- It shows the nearest jam within 15 km: `FILE 4 KM` and below it `OVER 6 KM`, rounded to whole km. For a closure ahead:
  `RIJSTROOK DICHT` and `OVER 3 KM`. Nothing ahead: dark.
- What it says is a minute or two old, as on the real road, so it can be a little wrong. It never changes within 300 m of you.
- Readable at 100 km/h from 150 m, by day and at night. In the promised world it shows the same words.
- Drivers do not react to it. They already react to the matrix signs.

### Step 6. The navigation

- **A screen in the middle of the dash**, drawn on a canvas like the one behind the wheel. In the bonnet and chase views
  the same picture sits small beside the speed, because there is no dash there.
- **A strip map, not a full map:** your road as a line going up, you at the bottom, the next 15 km. Junctions and splits as
  small marks with their distance. Slow stretches are orange, standing ones red, closed lanes a small cross.
- One line of text below: `File over 6 km · +9 min`. The minutes are the extra time against driving on freely.
- It is refreshed about once a minute, and it shows your real position all the time.
- **Calm:** no voice, no sound, no blinking and no advice. When nothing is wrong it is just a quiet green line.
- In Quiet and Normal it works too, showing the closures the game has already placed.
- Dim at night, like the other dash screen. A menu switch turns it off.
- Keep the data behind it in its own file (`src/navigation.js`), so a destination and route can be added later (F-33).

## Edge cases

- You stop on the shoulder, or stand still for ten minutes: the jam passes over you and leaves.
- You drive fast into a tail: the filled stretch must already be braking, with no emergency stops caused by the filling.
- A junction inside a jam: the on-ramp keeps feeding in and the exit still empties. Check for deadlock.
- You take the exit and rejoin, or cross to the other carriageway (F-65): the far layer covers the carriageway you started on.
  On the other one you get ordinary traffic, and the navigation says `Geen verkeersinfo`.
- Changing time of day or rain mid-drive: the far layer goes on from where it is.
- After a split the road's coordinates move (`rebase` in `src/session.js`): the far layer moves with them.
- 2, 3, 4 and 5 lanes. The closure's throughput scales with the lanes that stay open.

## How we'll know

- The full check from `AGENTS.md`. With Normal, `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction` and
  `jams` print the same as before. Run independent tools side by side, but never next to `perf`.
- `npm run far` passes, and someone has looked at its picture: slanted bands that move back from their cause.
- **The seam,** in the same tool with the near traffic attached: a far jam enters the window and passes through it. Its front
  keeps its speed within 5 km/h across the edge, the flow through the edge differs less than 10% between the layers, no
  collisions, and no more than one emergency stop in 10 minutes.
- `npm run perf` with a case standing in the queue.
- Slice 2: shots of the board from 150 m and of the navigation in all three views, by day and at night.

**Try it (slice 1):** `npm run dev`, open `?scenario=farjam` and drive with the traffic. Within about three minutes you reach the
tail. Stay in it. It should loosen from the front, with nothing there when you get out. Then choose Rush hour in
the menu and drive ten minutes. Does it feel like a jam that was already there, or like one that was put in front of you?

**Try it (slice 2):** Rush hour again. Compare the board, the navigation and what you then meet. Do you start looking ahead
for the tail?

## Not doing

- A setting for the number of jams.
- Making every drive busier: Normal stays as it is.
- A traffic report on the radio in this plan. Signs and navigation were chosen.
- Voice guidance, detour advice or an arrival time.

## Needs first

Nothing unbuilt: F-20, F-21, F-22's calibration, F-23, F-30 and F-65 are in the repo. The roadworks (Q-28) also changes closures in
`src/session.js` and `src/traffic.js`, and the N-road (Q-23) changes the route, so do not build any two of these at the same time.

## Not in this build

- Far jams on the oncoming carriageway, or on N-roads.
- Destination and route in the navigation (F-33), and trip mode (F-34).
- A radio report. `farTraffic.js` already knows where a jam is, how long it is and what caused it.
- The jam explainer inside the game. The tool's picture covers it for now.
- Jams from accidents, and jams from a busy on-ramp alone.
