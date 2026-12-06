// F-31 5.4: the roundabouts' cars in the world.
//
// The ring sim (src/roundabout.js) keeps (s, lat) marks and a direction in the
// motorway's frame; this turns them into poses and writes them into the same
// instanced batches as the motorway's traffic (F-54), so a roundabout costs no
// draw calls of its own.
import { TrafficView } from './trafficView.js';
import { inMirrorRange } from './vehicleInstances.js';

/** One car: pose it and feed its lamps, exactly as TrafficView does for a lane car. */
function drawCar(view, road, ring, car, sPlayer, cam, night, time) {
  const vis = car.vis;
  if (!vis) return;
  const q = ring.pose(car);
  const p = road.sample(q.s);
  const x = p.x + p.nx * q.lat;
  const z = p.z + p.nz * q.lat;
  // the ring's tangent (or the arm's axis) in world space
  const dx = Math.sin(p.h) * q.dirS + p.nx * q.dirLat;
  const dz = Math.cos(p.h) * q.dirS + p.nz * q.dirLat;
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.min(0.02, Math.max(-0.012, -(car.acc || 0) * 0.0045));
  TrafficView.pose(vis, x, z, yaw, pitch, 0, q.y);

  const ds = q.s - sPlayer;
  const phase = (time + ((car.id ?? 0) % 7) * 0.09) % 0.72;
  const blinkOn = phase < 0.38;
  const indL = car.indicator === -1 && blinkOn;
  const indR = car.indicator === 1 && blinkOn;
  view.inst.write(vis, night, !!car.brake, indL, indR, inMirrorRange(ds));

  if (Math.abs(ds) < 1500) {
    const lights = vis.look ? vis.look.lights : 'std';
    const st = { night, brake: !!car.brake, indL, indR, head: true, lights };
    TrafficView.glowPart(view.glow, vis.front, vis.emFront, cam, st, 1, q.y);
    if (vis.trailer) TrafficView.glowPart(view.glow, vis.trailer, vis.emTrailer, cam, st, 1, q.y);
  }
  if (night && Math.abs(ds) < 700) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const half = (car.frontLen || 2.2) / 2;
    const big = car.type === 'truck';
    view.beams.add(x + fx * half, z + fz * half, fx, fz, 0.3, big ? 32 : 26, 2.2, big ? 9 : 8, 0.035, big ? 0.2 : 0.16);
  }
}

/** Every car of every ring near you (called inside the instanced batch, like the F-48 convoys). */
export function drawRings(view, rings, road, sPlayer, cam, night, time) {
  if (!view.inst || !rings) return;
  for (const jt of rings.values()) {
    for (const ring of jt.rings) {
      for (const car of ring.all()) drawCar(view, road, ring, car, sPlayer, cam, night, time);
    }
  }
}
