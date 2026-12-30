// F-72: turning round in the road with yes/no keys, a leg at a time: slow down,
// left as far as the strip lets you, back to the right, and on. turnround.js
// checks it and clip.js films it (there it runs in the page, so nothing outside
// the function may be used in it).

/**
 * The keys to hold now. `st` keeps the leg ('slow' first) and how often it reversed;
 * `see` is what the driver sees: {left: angle still to turn, half: of the asphalt,
 * h: the road's heading, go: the oncoming lane is free, front, back: a car in the way,
 * steer: the key along the new lane}.
 */
export function turnKeys(st, p, see) {
  const keys = { throttle: false, brake: false, left: false, right: false };
  const kmh = Math.abs(p.v) * 3.6;
  const sn = Math.sin(p.yaw - see.h);
  st.leg ??= 'slow';
  st.legs ??= 0;
  // where the two ends of the car are, across the road
  st.nose = p.lat - (sn * p.len) / 2;
  st.tail = p.lat + (sn * p.len) / 2;
  const edge = see.half + 0.1;
  if (st.leg === 'slow') {
    // (nearly standing, until the oncoming lane leaves you the room a person would want)
    keys.brake = kmh > (see.go ? 12 : 2);
    if (see.go && kmh <= 12) st.leg = 'round';
  } else if (st.leg === 'round') {
    // left round as far as the strip beside the asphalt lets you
    if (Math.abs(see.left) < 0.35) st.leg = 'away';
    else if ((Math.abs(st.nose) > edge && Math.sign(st.nose) === -Math.sign(sn)) || see.front) st.leg = 'stop';
    else {
      keys.left = true;
      keys.throttle = kmh < 7;
    }
  } else if (st.leg === 'stop') {
    // (held on at a standstill, the brake selects reverse)
    keys.brake = true;
    // (round as far as it goes, and then the wheel over the other way before you move, F-88)
    keys.left = kmh > 1;
    keys.right = !keys.left;
    if (p.reversing) {
      st.leg = 'reverse';
      st.legs++;
    }
  } else if (st.leg === 'reverse') {
    keys.right = true;
    keys.brake = kmh < 5;
    if ((Math.abs(st.tail) > edge && Math.sign(st.tail) === Math.sign(sn)) || Math.abs(see.left) < 0.5 || see.back) st.leg = 'forward';
  } else if (st.leg === 'forward') {
    keys.throttle = true;
    keys.left = kmh < 1;
    keys.right = !keys.left;
    if (!p.reversing) st.leg = 'round';
  } else {
    keys.left = see.steer < 0;
    keys.right = see.steer > 0;
    keys.throttle = kmh < (Math.abs(see.left) > 0.15 ? 12 : 45) && !see.front;
    keys.brake = see.front && kmh > 1; // (someone is still standing there)
  }
  return keys;
}
