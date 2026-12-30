// The parts of a work body's merged geometry (the aPart attribute): what workBody.js' shader does with a vertex.
export const P_BODY = 0, P_WHEEL = 1, P_DARK = 2, P_PAINT = 3, P_BODY2 = 4, P_TRIM = 5, P_CHROME = 6, P_PAINT2 = 7;
// (F-31, the parallel road's) a cyclist's thighs and shins, left and right, which the
// vertex shader puts between hip, knee and pedal; skin, lamps, shoes, the beacon
export const P_THIGH_L = 8, P_SHIN_L = 9, P_THIGH_R = 10, P_SHIN_R = 11, P_SKIN = 12, P_HEADLAMP = 13, P_SHOE_L = 14, P_SHOE_R = 15, P_TAILLAMP = 16, P_BEACON = 17;
// (F-48) the bellows between two halves: dark, and nothing painted falls on it
export const P_RUBBER = 18;

/**
 * A lamp: k (head, tail, ind, marker), view (front, rear or side), x (z on the side)
 * and y of its centre, w and h; drawn on both sides unless `mid`. `em` are the glow
 * emitters (TrafficView.glowPart): [x, y, size, z?], the z defaulting to just off the face.
 */
export const L = (k, view, x, y, w, h, em, o = {}) => ({ k, view, x, y, w, h, em, ...o });
