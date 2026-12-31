// F-31: the roundabouts' and the N-roads' cars in the world.
//
// The ring sim (roundabout.js) and the N-roads (nroad.js) give a car's place as a
// pose in the world; this writes it into the same instanced batches as the
// motorway's traffic (F-54), so these cars cost no draw calls of their own.
import { TrafficView } from './trafficView.js';
import { inMirrorRange } from './vehicleInstances.js';
import { worldAt, otherWorld } from './tunnel.js';
import { NY } from './nroad.js';

/** One car: pose it and feed its lamps, exactly as TrafficView does for a lane car. `promised` is the body it wears. */
function drawCar(view, car, poseAt, me, cam, night, time, promised) {
  const vis = car.vis;
  if (!vis) return;
  // (the pose of its front body: a lorry's trailer follows by itself)
  const q = poseAt(car.len / 2 - (car.frontLen || car.len) / 2);
  const dist = Math.hypot(q.x - me.x, q.z - me.z);
  if (dist > 1600) {
    vis.root.visible = false;
    return;
  }
  vis.root.visible = true;
  view.inst.wear(vis, promised); // (F-48: the far land's own cars wear the future, from its junction on)
  const pitch = Math.min(0.02, Math.max(-0.012, -(car.acc || 0) * 0.0045)) - Math.atan(q.climb || 0); // (F-48: and the slope it is on)
  TrafficView.pose(vis, q.x, q.z, q.yaw, pitch, 0, q.y);
  const half = (car.frontLen || 2.2) / 2;
  // (F-48, the high land: a trailer lies on the slope behind its cab, and the light of the lamps on the road ahead)
  const climb = q.climb ?? (Math.abs(q.y - NY) > 0.5 ? 0 : null);
  if (vis.trailer && climb) vis.trailer.rotation.x = -Math.atan(climb);
  const beam = (...a) => (climb == null ? view.beams.add(...a) : view.beams.add(...a.slice(0, 8), q.y + 0.03, a[9], 1, 0.95, 0.85, (d) => climb * (d + half)));
  const phase = (time + ((car.id ?? 0) % 7) * 0.09) % 0.72;
  const blinkOn = phase < 0.38;
  // (a tractor's beacon flashes, by day too; a bicycle's crank goes round with its phase)
  const beacon = car.type === 'tractor' && (time * 1.4 + ((car.id ?? 0) % 5) * 0.2) % 1 < 0.22;
  const indL = beacon || (car.indicator === -1 && blinkOn);
  const indR = beacon || (car.indicator === 1 && blinkOn);
  if (car.type === 'bike') vis.plate = car.phase;
  view.inst.write(vis, night, !!car.brake, indL, indR, inMirrorRange(-dist));
  const lights = vis.look ? vis.look.lights : 'std';
  const st = { night, brake: !!car.brake, indL, indR, head: true, lights };
  TrafficView.glowPart(view.glow, vis.front, vis.emFront, cam, st, 1, q.y);
  if (vis.trailer) TrafficView.glowPart(view.glow, vis.trailer, vis.emTrailer, cam, st, 1, q.y);
  if (night && dist < 700) {
    const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
    const big = car.type === 'truck';
    if (car.type === 'bike') {
      beam(q.x + fx * half, q.z + fz * half, fx, fz, 0.5, 7, 0.4, 2, 0.035, 0.08);
      return;
    }
    beam(q.x + fx * half, q.z + fz * half, fx, fz, 0.3, big ? 32 : 26, 2.2, big ? 9 : 8, 0.035, big ? 0.2 : 0.16);
  }
}

/** Every car of every ring near you, and of the N-roads (called inside the instanced batch, like the F-48 convoys). */
export function drawRings(view, rings, net, me, cam, night, time) {
  if (!view.inst) return;
  const home = view.world, other = otherWorld(home);
  // F-48: a car wears the world of its ring or edge: the other one in the far land
  for (const jt of rings.values()) {
    const promised = worldAt(jt.j.sBridge, home) === 'promised';
    for (const ring of jt.rings) for (const car of ring.all()) drawCar(view, car, (a) => ring.pose(car, a), me, cam, night, time, promised);
  }
  if (net) net.eachCar((car, poseAt, tr, far) => drawCar(view, car, poseAt, me, cam, night, time, (far ? other : home) === 'promised'));
}
