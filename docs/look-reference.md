# How Dutch roads look: a reference

From a set of drive photos and one short video, taken by the user on one wet winter morning (added 2026-12-30): motorway, N-road, country
lane, town. Use it when you build or review anything you can see from the car. It says what is there, not what to build; the
items are in [BACKLOG.md](../BACKLOG.md).

- **Distances are estimates by eye**, marked "about". Nobody measured them. Numbers for the game come from the code and were
  read on 2026-12-30.
- It is one morning, in grey light and rain, around 9 °C. It says nothing about dry, sunny, dusk or night.
- The photos themselves are not in the repo: they show number plates and places. No real names here either.

## The light

- The sky is one bright, nearly even grey, with soft darker bands in it at most. It is the brightest thing in view by far.
- No shadows. Things are told apart by tone: dark trees, mid-grey road, pale sky.
- Colour is scarce, so it stands out: tail lamps, yellow plates, blue signs, wet green grass, rust-brown beech hedges and oak leaves.
- Far things fade to the sky's grey. Tree lines a few hundred metres off are already flat and pale.
- Nearly every car has its lamps on.

## The wet road

**Spray.** Every car makes it, not only lorries. Behind a car it is a low, thin puff at each rear wheel, about knee to bumper high,
that softens the bottom of the car and is gone within a few car lengths. You see through it. Behind a lorry it is a cloud.
In town, at low speed, there is hardly any.

**Tyre marks.** Wheels press lines through the water film: two darker or duller tracks per lane, with a brighter film between them and
along the edge. They are clearest just behind a car and where cars turn or change lanes, where they curve away from the lane.

**Reflections.** Three layers, from strong to weak:

1. Lamps: long vertical streaks, red under tail lamps, white or yellow under headlights, green and red under traffic lights. Broken up by
   the grain of the asphalt.
2. The dark shapes of cars, straight under them and blurred downwards. A car without its dark shape seems to float.
3. Poles, tree trunks and signs, as thin dark or coloured streaks, and the pale sky over everything else.

**How much depends on the road.** The motorway stays mostly matt grey, with weak reflections. N-roads shine in the tracks and at the edges.
Town roads are close to a mirror. (Probably porous asphalt on the motorway, which drains; not checked.)

**Standing water** lies along the edge of the asphalt, in the verge beside it and in side-road mouths, not in the middle of the lane.

## From the seat

**Windscreen.**

- The wipers clear an arc with a hard edge. Inside it is clean for a moment, then fills with separate small drops until the next wipe.
- Outside the arc the beads stay. At the pillar the blade leaves a thick, rippled ridge of water, dragged up and outward by the wind.
- Drops bend what is behind them: a lamppost wobbles, a building's edge smears. Headlights behind drops break into small sparkles.
- The dashboard reflects low in the glass: the row of vent slots, and the light pillar trim with its round speaker. Faint, but nearly always there.
- The wipers are big and black, blurred when they move, and two arms cross the view.

**Side windows.** Trickles run back almost level at speed, over a fine mist. The view through them is soft.

**Mirrors.** Beads sit on the door mirror's glass, so its picture is broken up. The interior mirror shows the rear window: blurred, with a wiper
and heating lines, and headlights as soft round blobs.

**Dashboard.** Matt dark grey, paler towards the glass because the sky lights it. Dials are the only strong colour: blue needles and rims,
white figures, small green lamps. A small screen carries the map, the next turn with its distance, and the time and distance to go.

## Kinds of road

### Motorway

- Two to four lanes, dashed lines between them, a solid line at each edge.
- Verge: a narrow strip of grass, guardrail, then a wall of bare trees and brown undergrowth, or open field. On a bridge a double guardrail and a
  railing instead.
- Median: guardrail with grass or a low concrete wall. Tall lampposts with two arms stand in it, at an even beat to the horizon.
- Lattice gantries with dark matrix signs per lane. Blue direction signs hang from the same gantry.
- **The vluchtstrook as a lane (spitsstrook):** traffic drives to the right of the solid line, under the gantry. The solid line stays, wide and
  clear, so the extra lane reads as something apart. Past it there is only a thin line and the grass: no shoulder left.
- A sunken stretch: sloping or upright concrete walls on both sides, then a low, wide viaduct with a pillar in the middle.

### N-road, 80

- One lane each way. Asphalt about 7 to 7.5 m wide.
- **Edge lines are dashed**, long and short. The middle changes along the way: one dashed line, a double line (solid or dashed),
  a hatched wedge before an island.
- **From the asphalt outward:** a grass verge of about 2 to 4 m, a row of trees standing in it or just behind it, then a cycle path of about 2 to
  3 m with its own dashed line, then a field, hedge or garden. Often on both sides. No ditch in most of the photos.
- Trees: tall, bare, about 8 to 12 m apart in long even rows, with trunks close enough that the branches frame the road.
  Open stretches in between, with one big tree on its own.
- Side roads and farm entrances every few hundred metres: a break in the edge line, give-way triangles, sometimes a brick apron. Cars slow down
  and signal for them.
- Traffic islands with a blue arrow sign on a yellow post, and a lamppost.
- Along it: white posts with a reflector, short wooden posts, lampposts at junctions only, orange or red farmhouse roofs, green barns.

### Country lane, 60

- One strip of worn asphalt or concrete, about 3.5 to 5 m, no lines at all.
- The verge is mud and leaves at the edge of the asphalt, driven soft. Birches, ivy-covered trunks and brown hedges stand right behind it.
- A farm with a red-brick barn close to the road.

### Junction with traffic lights

- Announced: a warning sign about 150 m ahead, then the road widens into lanes with arrows.
- Lights hang over each lane from a gantry and stand on black-and-white posts beside it. The heads are black with a pale rim.
- The queue fills the lanes unevenly. Its lamps, and their streaks in the road, are most of the colour in the picture.
- Middle islands with brick paving and pale kerbs, tall lampposts, direction signs seen from the back.

### Into town, 70 to 50 and below

- The start is one clear place: blue town signs on both sides, with the new limit under the name.
- Then the parts change: kerbs instead of soft edges, lampposts all along, clipped beech hedges, a median with grass, noise walls, offices with flags,
  a sports field behind high netting, blocks of flats set back.
- In the village itself: brick houses with steep roofs close to the pavement, red cycle lanes on the road, planters on islands, shop signs, and in
  December lights in the trees and on the fronts.

## Next to the game today

| | In the photos | In the game (2026-12-30) |
|---|---|---|
| Spray | every car | lorries only (`src/spray.js`) |
| Tyre marks | left by the cars, curve with them | a fixed shine in the wheel tracks (`src/scenery.js`) |
| Reflections | lamps, dark car shapes, poles | lamps and lit signs; cars only block them (`src/streaks.js`) |
| Drops | bend the view, wiped in an arc | one drop picture that fades in and out (`src/wipers.js`) |
| Mirrors | wet glass | clean glass; spray shows in them |
| Vluchtstrook | sometimes a lane | never a lane (F-25) |
| N-80 middle | changes along the way | two solid lines with a green strip, everywhere |
| N-80 edge lines | dashed | dashed, 3 m in every 6 |
| N-80 from the asphalt outward | verge, trees, cycle path | verge, ditch, then the trees or the parallel road |
| N-80 tree rows | about 2 to 4 m from the asphalt, 8 to 12 m apart | about 9 m from it, 16 m apart, on about a third of the stretches |
| N-80 side roads | every few hundred metres | only at roundabouts and T-junctions |
| Traffic lights, town | yes | none (F-76, F-87) |
