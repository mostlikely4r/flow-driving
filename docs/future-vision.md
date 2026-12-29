# Flow Driving: the future vision

Status: adopted 2026-12-24 as the direction (written 2026-12-23, second version). [vision.md](vision.md) holds the
pillars and milestones that follow from it. Details here are still settled per item, in its spec. Pictures marked *concept* are drawn to show a mood. They are not
game screenshots.

> **Changed 2026-12-29:** the future is no longer spread over one country, old next to new. It lies on the other side of a
> tunnel: in under a river, through a swell of white light, out of a terraced hill, and then everything is future, your own car
> too. The other way, everything is the past. A few old things stay in the future. The plan is
> [specs/F-48-tunnel.md](specs/F-48-tunnel.md). Where this page says "one country", "unevenly spread" or "old next to new",
> that decision wins; the books' reading, the look, the sound and the rules against generic sci-fi still hold.

## The game in one page

**You drive home through one Netherlands where the promised future arrived, but not everywhere.**

It has the presence of a racing game and none of the race. The skill is the one you already practise
on the A12: watching distances and relative speeds, seeing a lorry about to pull out, making room
before you are asked. The reward is a stretch of road where everything fits together and you had a
part in it.

Three things make it this game and no other:

1. **Traffic is the opponent, the partner and the scenery.** Other games simulate a car and add
   traffic. This one simulates traffic and gives you a car.
2. **The air does the drawing.** Rain, haze, low sun and darkness decide what you see and what you only
   sense. Two glaring lights in the deep dark is one example; a hazy blue polder horizon is another.
3. **The future is unevenly spread.** An ordinary saloon beside a red guideway, an old city behind new
   terraces, a stretch of tired asphalt nobody got round to. Old next to new, as in the real world.

**The test for everything:** for one second, do you forget you are behind your PC?

## What I heard you ask for

- **Realistic driving, not racing.** The game is the rules, the flow, and the anticipating, tracking
  and planning.
- **Nothing may take you out of it.** It doesn't need 4K houses up close. It needs nothing in view that
  jars. My first forest and cyclist did, and they are gone from this guide.
- **Crashing is not the point, but a fake crash breaks the game.** The physics must hold up when things
  go wrong.
- **Rain works.** It should not have to rain forever to look good.
- **Need for Speed III is the feeling, not the bar.** Looking back at it, you put the bar higher. What you
  remember is the shine on the cars, the lamps front and back, and land that was a little more than flat.
- **Our own models, but better.** No bought ones needed.
- **The future is progressive:** old next to new. A tunnel can work, and so can a part of the country
  that was left behind. The mechanics stay the same everywhere.

### What I see in your books

Confirmed by you on 2026-12-23, so designs can build on it. The photos stay out of the repository, and we
make our own designs in this spirit.

- **The guideway carries ordinary cars.** A normal eighties saloon rides on red lanes with a guide strip
  down the middle, on a deck over the median with planted edges. Below it, plain traffic on plain asphalt.
- **Freight has its own way:** containers in half-open troughs along the verge, which dive into round
  tunnels at the overpass.
- **The network fans out.** Orange tracks leave the motorway in long parallel curves through fields, and
  what looks like a windmill stands beside them.
- **Pyramids are hills you live on.** Rough concrete terraces, overgrown, with a sloping glass spine and
  water at the foot. Not the smooth white ones I drew.
- **The new city stands against the old one.** Towers over the road along the water, with the canal city
  right behind.
- **Homes travel.** People live on the road with one or two trailers, and a crane slots the home into a
  terrace.
- **The cockpit is warm:** a big arched windscreen, tan leather, a screen in the hub of the wheel, a
  keypad. Outside hang diamond-shaped signs with segment digits.
- **Junctions are practical:** carpool lanes, a reversible middle lane, a little control booth.
- **The airliner is one thick wing** with the seats inside it and engines on top at the back. The ship is
  broad, with a bridge like a gate.
- **Everything is used.** People sit, load cars, sail. It is sunny, green and a bit weathered.

## Where the game stands

![Today, from the driver's seat at night. A real screenshot from 23 December.](media/future/now-night.jpg)

The traffic is the strong part: personas, signals that mean something, zip merging, rain, jams that
dissolve from the front. The picture lags behind it. I looked at day, dusk and night, and most of
the gap is not polygon count:

| What you see now | Why it breaks the spell | What fixes it |
|---|---|---|
| Night is pure black over more than half the frame | Real night has a glow on the horizon, wet air and silhouettes against sky | Night sky with glow, tree lines, haze |
| Lights are bright dots | A headlight lights the air, the road and the car in front of it | Light in fog, reflections, glare on the glass |
| The world ends at the guardrail | You drive past nothing, so 100 km/h feels like 50 | Layers: verge, ditch, tree belt, horizon |
| The cockpit is flat dark planes | It fills half the screen and never reacts to light | Dash materials, instrument glow, passing lamps sweeping through |
| Cars are bevelled boxes with rectangular lamps | You can't tell one from another by its lights | Real bodies and a light signature per model |
| Speed is shown in two places | You read a number instead of the road | One instrument, in the car |
| The car glides | No weight, no surface, no wind | Body motion, road texture and sound, gusts |
| Contact feels fake | A knock at speed has no consequence you believe | Real rigid-body crashes, see Mechanics |

### The look test: our own, made better

![Look test, wet dusk. Real three.js, our own cars. Not in the game yet.](media/future/look-wet.jpg)

![Look test, dry day. The same cars and the same road.](media/future/look-dry.jpg)

Everything in these two pictures is made by our own code: no model files and no downloaded textures. It is
a separate test in `spikes/look/`. What made the difference, in order:

1. **One smooth body per car** instead of joined blocks, so the sky slides over the paint in one line.
2. **A sky worth reflecting.** Paint, glass and road all mirror it. Shine is mostly a matter of what there is
   to mirror.
3. **Lamps with a shape** that light the air and the wet road.
4. **Land that rises.** A bank, a ditch and a belt of trees that fades into haze.

What still falls short: the trees look like clouds on sticks up close, the side windows are flat, the cars
need more variety, and it has no interior, no mirrors and no real traffic.

## Pillars: add a fourth

Keep the three and their order. Add one at the end:

4. **Present.** It feels like being there. Light, sound and weight serve the moment you forget the
   screen.

The current text says visual quality is a bar and "never justifies a feature on its own". For what
you now describe, that rule is wrong: a train passing in the dark changes nothing in traffic and is
still worth building. Putting it fourth keeps it honest:

- Present against Readable: headlight glare may dazzle, but never hide a brake light you need.
- Present against Calm: no camera shake for excitement, no near-miss slow motion.
- Present against Authentic: a boring stretch of A12 stays boring. It is what makes the train land.

For the future parts, Authentic means *true to what people around 1990 believed*. That rule already
exists and it stays.

One rule comes with it: **the weakest thing in view sets the quality.** One bad cyclist spoils a good
street. Something we can't yet draw or move convincingly stays out, or stays far away, until we can.

## The loops

**Seconds: read, predict, place, breathe.** A van closes on a lorry two lanes over. It will pull out.
You ease off by three km/h; it signals, moves, and the gap closes behind it without anyone braking.
Everything in the game serves this loop. It works today and needs more ways to answer you: a hand
raised, a double blink of the hazards, a lorry flashing you back in.

**Minutes: one drive.** Ten to twenty-five minutes with a shape:

1. *Leave.* A street or an on-ramp, a cold engine, a radio already on.
2. *Join.* The merge, where the game always asks something of you.
3. *Flow.* Long, quiet, half the drive. This is the point, so don't fill it.
4. *One situation.* A jam wave, roadworks, a cloudburst, an exceptional transport.
5. *Arrive.* An exit, a slower road, a parking space, the engine ticking as it cools.

**Weeks: the logbook.** No points, levels, currency or unlocks; every drive is open from the start.
The car keeps a logbook instead, a line or two per drive in plain words: *"A12, rain. 14 minutes
behind a caravan. Let a lorry in at Bunnik and it thanked you."* The moment detectors behind Proefrit
already recognise much of this. Over time the logbook fills with places, weather and drivers you
met, and you get to know a road the way a commuter does.

**What I'd leave out:** scores, stars, damage repair, car upgrades, police chases, missions with a
fail state. Fines stay parked. Each of them would make the traffic an obstacle again.

## Mechanics

**Driving feel: honest physics, tuned for calm.** My first version said a full tyre model would go
unnoticed. That was wrong: you notice it the moment something goes wrong. Your car needs a real body on
four springs and four tyres that can lose grip. In normal driving you feel it as:

- *Weight.* The nose dips under braking, the body leans on a ramp, a loaded lane change takes a
  moment to settle. Springs exist since the last look-and-feel pass; they need to reach your eyes
  and ears more.
- *Surface.* Quiet porous asphalt, louder old asphalt, concrete joints, the thump of a bridge
  expansion joint, the rumble of the edge line.
- *Air.* A push as you pass a lorry's bow, a pull beside it, side wind on a dyke or a bridge.
- *Limits, gently.* Wet grip, standing water, a long braking distance. You meet them by driving badly,
  not by racing.
- *A crash that convinces.* Rare, short and heavy: the sound, the car thrown off line, bent metal, then
  silence and hazard lights. The cars behind brake and steer round you. The struck car becomes a real
  body too. No score and no slow motion. The drive ends there, or you pull onto the shoulder.
- *Low speed.* Creeping in a jam, holding on a slope, pulling away smoothly at a light. Town depends
  on this and today it is the thinnest part.

**Talking without words.** The indicator, headlights, position in the lane and lifting off are your
vocabulary. Add a thank-you wave and hazards at the tail of a jam. Drivers should remember you for a
kilometre: let one in, and it lets the next one in.

**Trips.** Pick a destination, a time and the weather, or press *Just drive*. Navigation speaks
sparingly and the blue signs do the rest.

**Riding along.** Hand the wheel to a persona and look out of the window. The bot already drives with
only what a player can see, so this is cheap, and it is the calmest mode the game can have.

**Town** is its own traffic game and gets its own rules of attention. The turn on the right with a
cyclist somewhere in your mirror is the best single moment in it: *is she going straight on, and has
she seen me?* It reuses the core loop at 30 km/h, with people in place of lanes.

Town comes only when a cyclist can move like a person. You pass one slowly and close by, which makes it
the hardest thing in the game to get right.

## The look

**The rule: silhouette first, light second, detail last.** Decide what a thing is from its outline in
the dark, then from its lamps, and only then model it.

**Cars by distance.** This is your "vague shapes", written as a budget:

| Distance | What you see | What we build |
|---|---|---|
| 0–40 m | A car: body, glass, plate, a driver's head | Full model, reflections |
| 40–150 m | A dark shape with a face | Silhouette plus its lamp signature |
| 150–600 m | Two lights and their glare | Points of light in haze |
| Beyond | A white stream and a red stream | One glowing ribbon |

A dozen good bodies are enough: hatchback, modern estate, saloon, SUV, small city car, electric crossover,
old square estate, delivery van, camper, rigid lorry, articulated lorry, coach. Our own designs,
no brands, and every persona keeps its tell.

**Four kinds of light carry the game:**

- *Deep night.* Unlit road, forest or polder. Your beams are the world. The horizon glows faintly
  orange over a city and violet over greenhouses.
- *Wet dusk.* Every tail light doubled in the road. The prettiest jam you have ever been in.
- *Flat grey.* The honest Dutch day: no shadows, horizon dissolved. Already built, and worth keeping
  plain.
- *Low sun.* Long shadows of poplars across the road, a visor moment, gold on wet fields.

**Why rain works, and how to have it without rain.** Rain hides what is far, darkens what is near and ties
everything together with one light. That is a method, not only weather. Every hour needs its own veil:

| Hour | What does the hiding | What holds it together |
|---|---|---|
| Rain and dusk | Spray, drops on the glass | Lights mirrored in the road |
| Clear day | Damp Dutch haze; distance fades to pale blue | Big cloud shadows, one warm sun |
| Low sun | Glare into your eyes | Long shadows, everything in outline |
| Night | The dark itself | Beams, and a glow on the horizon |
| Grey | Horizon dissolved in the sky | One flat, soft light |

Your books do this too: in nearly every sunny picture the distance washes out to pale blue, and only the
foreground is drawn sharp. That is how a bright day can work here.

**Weather is a place in time:** ground fog over ditches at dawn, a shower you see coming from five
kilometres off, first frost, one rare snow day when everyone does 50.

**Screen.** No floating interface while you drive. Speed, cruise and navigation live in the car's
own dash. Help and signs appear only when you ask.

![Concept: wet dusk. Everyone is stuck, and it is beautiful.](media/future/rain.jpg)

## The world: the Netherlands you got

Build **places with a character**, not kilometres. Each needs one thing you would tell someone about.

| Place | The thing you remember | Mostly needs |
|---|---|---|
| Polder motorway | Sky, turbines, a train keeping pace | Rail line, horizon layers |
| Forest (Veluwe) | A black wall on both sides, eyes in the verge | Dense trees, a wildlife bridge |
| River bridge | The climb, the wind, barges far below | Bridge, water, gusts |
| Harbour at night | Flares, cranes, a thousand small lights | Skyline kit |
| Airport stretch | A plane crossing low overhead with its lights on | Planes and their sound |
| City ring | Merges every kilometre, tunnels, sound walls | Weaving traffic, tunnel light |
| N-road with trees | Oncoming lights between trunks, a tractor | The N-road (planned) |
| Village and town | Cyclists, speed humps, a bridge that opens | The town traffic model |

The train comes first. You named it yourself, it touches no traffic code, and a row of lit windows
overtaking you in the dark is the cheapest wonder on this list.

![Concept: the polder at night. The intercity keeps pace for a while, then leaves you behind.](media/future/train.jpg)

## The world: where the future arrived

### One country, unevenly finished

I first proposed two separate worlds with a tunnel between them. Your version is better: **one
Netherlands, where some regions got the future and others were left behind.** It needs no explanation, and
it gives the road a story. You read how far the future came by what is beside you:

| Region | Road | What stands there |
|---|---|---|
| Left behind | Patched asphalt, old lamps, a level crossing | Farms, sheds, an unfinished pillar in a field |
| In between | The A12 with a guideway over the median | Ordinary cars above and below, freight in troughs |
| Arrived | Long stacked curves, tracks fanning out | Terraced hills, water, the airliner overhead |

**The driving is the same everywhere:** the same rules, drivers and physics. What changes is what you must
read, such as a car coming down from the guideway into your lane. The old and the new meet in traffic too:
a wedge car stuck behind a caravan.

### The Markerwaard is where it went furthest

The Netherlands really did plan a future it never built. The Markerwaard was to be the last great polder of
the Zuiderzee Works. The dyke between Enkhuizen and Lelystad was closed in 1975 and is still there; the
land behind it was never drained. In this game it was, and it became the showpiece.

The tunnel under the water is one way in, and a beautiful one: concrete rings, then glass, then evening sun.
It is a road in the same country, not a gate to another world. The F9 switch can stay as a toy.

### What is there

| Promised | Stands for today's | What it does for the drive |
|---|---|---|
| Wedge cars among ordinary ones | The same dozen bodies | Same personas, new silhouettes |
| Freight in troughs and round tunnels | Lorries in the right lane | Fewer lorries where the future arrived |
| Living trailers that slot into a terrace | Caravans | The slow, wide thing ahead of you |
| Guideway with coupled convoys | The left lane | Merging into a convoy is a new and gentle skill |
| Tube trains, glass where they cross the road | Intercity | The train beside you, only faster and silent |
| Terraced concrete hills with glass and greenery | Suburbs and sheds | Landmarks to steer by, lit from inside |
| An airliner that is one thick wing | Planes on approach | Its shadow crosses eight lanes |
| Sea dyke boulevard with gardens | Sound walls | The Atlantica stretch |
| Interchanges in long, stacked curves | Cloverleaf | Nobody stops, everybody weaves |
| Diamond-shaped segment signs, a cheerful traffic computer | Matrix signs | Politely wrong about the future |

### Rules that keep it from becoming generic sci-fi

- **Believed, not cool.** It must look like something a 1990 engineer would defend in a meeting.
  No neon, no dystopia, no hovering cars.
- **Dutch.** Dykes, water, blue signs, bicycles in tubes, a caravan on the guideway.
- **Flow is the technology.** Its miracle is that the traffic works. Here you finally drive on the
  road network everyone promised, with the same stubborn drivers slightly spoiling it.
- **Lived in.** Weathered concrete, laundry, people on terraces. Never a clean showroom.
- **Slightly sad.** The left-behind stretch knows it was passed over. Never say so.
- **Our own designs.** In the spirit of the books you love, never copies of their drawings.

This changes earlier decisions in F-48: the future stops being a separate mode, and "the traffic stays
untouched" no longer holds where cars join or leave the guideway.

## Sound

Sound is half of presence and the cheapest half. In order of effect:

1. **Tyres on the road**, changing with surface, speed and wet. At 100 km/h this is louder than the
   engine.
2. **Passing sound:** each car a short swell, a lorry a wall, a tunnel closing over you.
3. **The cabin:** indicator relay, wipers, rain on the roof, the seat, a door closing at the end.
4. **The world:** a train's rising hum, a plane, wind across a bridge, a bicycle bell.
5. **Radio.** Your own music stays. Add an original station of our own: a night presenter and traffic
   reports that name the jam you are actually in. *Radio Toekomst*, stronger the closer you get to
   the new land, is relentlessly cheerful.

Most of this should be recorded sound. The game synthesises everything today, and tyres and rain are
where that shows most.

## Beyond the game

- **Photo and film.** An onlooker camera on a viaduct or in the verge, long-exposure light trails,
  and a clip of your last minute. The game's best advertisement is ten seconds of traffic at night.
- **The trailer:** a rainy A12, old asphalt, a red guideway rising out of the mist, title.
- **The book.** A small in-game brochure for the Markerwaard, printed "1991", as the guide to the
  new land. It can hold all explanation, so the world itself never has to.
- **Audience:** people who like Euro Truck Simulator for the evenings, not the lorries. The browser
  link is a real advantage: a stranger is on the A12 in ten seconds.

## Engine

**Stay with three.js, and for now with the renderer we have.** I first advised moving to three.js's newer
renderer. The look test runs on the game's current version and current renderer, so this step in quality
does not need that move. That saves rewriting the shaders and the effects chain.

- *Measured:* about 25 ms a frame (40 per second) on a GTX 1080 Ti at 1920x1080, with 43 vehicles. One earlier
  run gave 14 ms; I do not know why they differ, so count on the slower one. It also freezes for a few
  seconds while loading. Both need work before this goes into the game.
- *Not measured:* 100 vehicles, the mirrors and the real traffic code on top of that. The cars in the test are
  drawn one by one; the game's batching (F-54) has to be carried over.
- *Later, if needed:* the newer renderer adds light in fog and many lamps at once. Godot stays the last resort;
  its good renderer does not run in the browser.

Crash physics would come from a physics library such as Rapier, which runs in the browser. I have not tried it.

**Our own models are the plan.** Cars, lorries, land and buildings suit it: they are smooth or regular shapes.
People and cyclists are the hard case, because they have to move. Recorded sound is still an open question.

## The way there

Each step is worth playing on its own. Sizes use the backlog's scale.

### 1. One kilometre, wet and dry (L)

*Changed 2026-12-24:* not built beside the game. F-67 put the cars and sky straight into it, and the rest of
this step follows the same way: land (F-68), sound (F-69), wet road (F-24) and the crash (F-70).

One kilometre of A12, growing out of the look test, beside the game and not in it. **First in rain at dusk**, the
mood you already love. **Then the same kilometre dry, on a clear day**, where nothing hides. Our own
car bodies, trees that hold up beside the road, tyre sound, and one crash you can cause.
**Done when** the rain version feels like being there, the dry version has nothing in it that jars you, and
the crash makes you wince. All at 60 frames per second with 100 vehicles. Then the cars
and the sky move into the game first, because they change every drive at once.

### 2. The A12, worth looking at (XL, split)

Bring that standard to the existing motorway: light, haze, horizon, a dozen cars, the cockpit, sound,
weight. No new roads.
**Done when** a random screenshot at dusk makes someone ask what game that is.

### 3. A drive with a beginning and an end (L)

The N-road, a destination, navigation, the logbook, three finished places: polder with train, forest,
river bridge. The forest waits for trees that hold up in your headlights.
**Done when** you drive home for twenty minutes and want to tell someone what happened.

### 4. The first piece of future (L)

Two kilometres where the old A12 meets the new: tired asphalt, then the guideway rising beside you with
ordinary cars on it, one terraced hill by the water, freight sliding into its tunnel.
**Done when** you drive it a second time just to look around.

### 5. Town (XL, split)

One neighbourhood: a traffic light, a roundabout with a cycle path, one right turn that matters.
The cyclist is made and judged on its own first, before a single house is built.
**Done when** you check your mirror for a cyclist without thinking.

### 6. The Markerwaard (XL, split)

The tunnel and the full new network: stacked interchanges, convoys you can join, the city, tube trains.

I put the first piece of future before town on purpose. Town is the bigger risk, because everything in it
is slow and close. The future next to the old is what makes this game unlike anything else.

### What this means for the current queue

- **Carry on:** the N-road (F-31), roadworks zip (F-22) and far traffic (F-61). That is mostly
  traffic work, which survives any choice of renderer.
- **Bring forward:** car models (F-10, F-11), the rail line (F-49), trip mode (F-34).
- **Hold:** small visual polish on the old car bodies and sky, and the remaining slices of F-48 until step 4.
- **Stay parked:** the other futures (F-60). One promised world done with conviction beats six.

## What could sink it

- **Scope.** A country in three stages, a town and a new renderer is a studio's list. The answer is small finished
  places: one kilometre that holds up beats fifty empty ones.
- **Beautiful and unreadable.** Fog and glare hide intent. Every new effect gets checked against brake
  lights and indicators at 150 m.
- **Losing the calm.** Wonders lose their force when they come every minute. At most one per drive
  that you did not expect.
- **The future as wallpaper.** The driving stays the same, so the new roads must give you new things to
  read: cars joining from above, long merges, convoys.

## What I need from you

1. One country with an uneven future, instead of two worlds: **yes**, adopted 2026-12-24; **replaced 2026-12-29** by the tunnel.
2. "Present" as the fourth pillar: **yes**, adopted 2026-12-24.
3. May the project use recorded sound for tyres, rain and passing cars? **Yes**, decided 2026-12-24.
