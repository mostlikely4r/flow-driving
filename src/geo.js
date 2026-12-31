// Geometry accumulation for the streamed scenery: many small pieces, one mesh per material.
import * as THREE from 'three';

export class GeoBuilder {
  constructor(colors = false) {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = colors ? [] : null;
  }
  tri(a, b, c, ua, ub, uc, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    this.p.push(...a, ...b, ...c);
    this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.u.push(...ua, ...ub, ...uc);
    if (this.c) {
      const cc = col || [1, 1, 1];
      this.c.push(...cc, ...cc, ...cc);
    }
  }
  quad(a, b, c, d, ua, ub, uc, ud, col) {
    this.tri(a, b, c, ua, ub, uc, col);
    this.tri(a, c, d, ua, uc, ud, col);
  }
  addGeo(geo, matrix, color) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(matrix);
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    const U = g.attributes.uv ? g.attributes.uv.array : null;
    for (let i = 0; i < P.length / 3; i++) {
      this.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      this.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      this.u.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0);
      if (this.c) this.c.push(...(color || [1, 1, 1]));
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  get empty() {
    return this.p.length === 0;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
export function mat(x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
  _q.setFromAxisAngle(_up, yaw);
  return _m4.compose(_v.set(x, y, z), _q, _sc.set(sx, sy, sz)).clone();
}

/** A quad that always faces up, whichever way the caller happened to wind it; `col` for a builder with colours. */
export function groundQuad(b, A, B, C, D, uv = [[0, 0], [0, 0], [0, 0], [0, 0]], col) {
  const ux = B[0] - A[0], uz = B[2] - A[2];
  const vx = C[0] - A[0], vz = C[2] - A[2];
  if (uz * vx - ux * vz >= 0) b.quad(A, B, C, D, uv[0], uv[1], uv[2], uv[3], col);
  else b.quad(A, D, C, B, uv[0], uv[3], uv[2], uv[1], col);
}
