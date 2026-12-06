import type { Vec } from '../types.ts';

export const LIGHT_SECONDS = 31_557_600;
export const AU_LY = 499.004783836 / LIGHT_SECONDS;
export const PC_LY = 3.261563777;
export const KM_LY = 1 / (299_792.458 * LIGHT_SECONDS);
export const ZERO: Vec = [0, 0, 0];
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, factor: number): Vec => [a[0] * factor, a[1] * factor, a[2] * factor];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec) => Math.hypot(...a);
export const distance = (a: Vec, b: Vec) => norm(sub(a, b));
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const unit = (a: Vec): Vec => norm(a) > 0 ? scale(a, 1 / norm(a)) : [1, 0, 0];
export const lerp = (a: Vec, b: Vec, f: number): Vec => add(a, scale(sub(b, a), f));
export const rad = (degrees: number) => degrees * Math.PI / 180;
export const deg = (radians: number) => radians * 180 / Math.PI;

export function segmentDistance(center: Vec, start: Vec, end: Vec) {
  const direction = sub(end, start);
  const square = dot(direction, direction);
  if (square === 0) return distance(center, start);
  const fraction = clamp(dot(sub(center, start), direction) / square, 0, 1);
  return distance(center, lerp(start, end, fraction));
}

export function equatorial(ra: number, dec: number, distanceLy: number): Vec {
  return [
    distanceLy * Math.cos(rad(dec)) * Math.cos(rad(ra)),
    distanceLy * Math.cos(rad(dec)) * Math.sin(rad(ra)),
    distanceLy * Math.sin(rad(dec)),
  ];
}

/** Flat ΛCDM, H0=67.4 km/s/Mpc and Ωm=0.315. Both outputs are expressed in ly. */
export function cosmology(z: number) {
  const distanceConstant = 299_792.458 / 67.4 * PC_LY * 1e6;
  let comoving = 0;
  let lookback = 0;
  const intervals = 512;
  const step = z / intervals;
  for (let i = 0; i <= intervals; i++) {
    const onePlusZ = 1 + i * step;
    const inverseHubble = 1 / Math.sqrt(.315 * onePlusZ ** 3 + .685);
    const weight = i === 0 || i === intervals ? 1 : (i % 2 === 0 ? 2 : 4);
    comoving += weight * inverseHubble;
    lookback += weight * inverseHubble / onePlusZ;
  }
  return { comoving: comoving * step * distanceConstant / 3, lookback: lookback * step * distanceConstant / 3 };
}
