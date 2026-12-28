/** Do two boxes in the world overlap? (separating axes, 5 cm slack) */
export function touch(a, b) {
  const ax = [[Math.sin(a.yaw), Math.cos(a.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)]];
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [fx, fz] of ax) for (const [ux, uz] of [[fx, fz], [-fz, fx]]) {
    const ext = (o) => {
      const sx = Math.sin(o.yaw), cz = Math.cos(o.yaw);
      return (Math.abs(sx * ux + cz * uz) * o.len + Math.abs(-cz * ux + sx * uz) * o.width) / 2;
    };
    if (Math.abs(dx * ux + dz * uz) > ext(a) + ext(b) - 0.05) return false;
  }
  return true;
}
