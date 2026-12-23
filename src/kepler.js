/**
 * Where the planets are on a given date.
 *
 * Each orbit is an ellipse described by six numbers that drift slowly over the
 * centuries. The numbers are JPL's "Keplerian Elements for Approximate
 * Positions of the Major Planets", good from 1800 to 2050:
 * https://ssd.jpl.nasa.gov/planets/approx_pos.html
 *
 * No DOM and no three.js in here, so the tests can run it on its own.
 */

const RAD = Math.PI / 180;
const J2000 = 2451545;

// [value at the year 2000, change per century] for:
//   a     half the long axis, in astronomical units
//   e     how stretched the ellipse is
//   I     tilt against Earth's orbit, degrees
//   L     mean longitude: where the planet would be if it moved at a steady speed
//   peri  longitude of the point closest to the Sun
//   node  longitude where the orbit crosses Earth's plane going up
const ELEMENTS = {
  Mercury: { a: [0.38709927, 0.00000037], e: [0.20563593, 0.00001906], I: [7.00497902, -0.00594749], L: [252.2503235, 149472.67411175], peri: [77.45779628, 0.16047689], node: [48.33076593, -0.12534081] },
  Venus: { a: [0.72333566, 0.0000039], e: [0.00677672, -0.00004107], I: [3.39467605, -0.0007889], L: [181.9790995, 58517.81538729], peri: [131.60246718, 0.00268329], node: [76.67984255, -0.27769418] },
  Earth: { a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], I: [-0.00001531, -0.01294668], L: [100.46457166, 35999.37244981], peri: [102.93768193, 0.32327364], node: [0, 0] },
  Mars: { a: [1.52371034, 0.00001847], e: [0.0933941, 0.00007882], I: [1.84969142, -0.00813131], L: [-4.55343205, 19140.30268499], peri: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343] },
  Jupiter: { a: [5.202887, -0.00011607], e: [0.04838624, -0.00013253], I: [1.30439695, -0.00183714], L: [34.39644051, 3034.74612775], peri: [14.72847983, 0.21252668], node: [100.47390909, 0.20469106] },
  Saturn: { a: [9.53667594, -0.0012506], e: [0.05386179, -0.00050991], I: [2.48599187, 0.00193609], L: [49.95424423, 1222.49362201], peri: [92.59887831, -0.41897216], node: [113.66242448, -0.28867794] },
  Uranus: { a: [19.18916464, -0.00196176], e: [0.04725744, -0.00004397], I: [0.77263783, -0.00242939], L: [313.23810451, 428.48202785], peri: [170.9542763, 0.40805281], node: [74.01692503, 0.04240589] },
  Neptune: { a: [30.06992276, 0.00026291], e: [0.00859048, 0.00005105], I: [1.77004347, 0.00035372], L: [-55.12002969, 218.45945325], peri: [44.96476227, -0.32241464], node: [131.78422574, -0.00508664] },
};

export const PLANETS = Object.keys(ELEMENTS);

export const toJulian = (date) => date.getTime() / 86400000 + 2440587.5;
export const fromJulian = (jd) => new Date((jd - 2440587.5) * 86400000);

export function elementsAt(name, jd) {
  const centuries = (jd - J2000) / 36525;
  const now = {};
  for (const [key, [value, rate]] of Object.entries(ELEMENTS[name])) now[key] = value + rate * centuries;
  return now;
}

/**
 * Kepler's equation: M = E - e sin E. We know M, which grows steadily with
 * time, and want E, which gives the position. There is no formula for E, so
 * start from a guess and let Newton's method walk it in. Planet orbits are
 * nearly round, so it settles in three or four steps.
 */
export function solveKepler(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 12; i++) {
    const step = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return E;
}

/** A point on an orbit, turned from the ellipse's own plane into the ecliptic. */
function place({ a, e, I, peri, node }, E) {
  const x = a * (Math.cos(E) - e);
  const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = (peri - node) * RAD;
  const o = node * RAD;
  const i = I * RAD;
  const along = x * Math.cos(w) - y * Math.sin(w);
  const across = x * Math.sin(w) + y * Math.cos(w);
  return {
    x: along * Math.cos(o) - across * Math.sin(o) * Math.cos(i),
    y: along * Math.sin(o) + across * Math.cos(o) * Math.cos(i),
    z: across * Math.sin(i),
  };
}

const turn = (radians) => ((radians / (2 * Math.PI)) % 1 + 1) % 1;

/**
 * Position around the Sun in astronomical units. `phase` runs from 0 to 1 over
 * one lap, at a steady rate, starting at the closest point to the Sun.
 */
export function position(name, jd) {
  const now = elementsAt(name, jd);
  const phase = turn((now.L - now.peri) * RAD);
  const at = place(now, solveKepler(phase * 2 * Math.PI, now.e));
  return { ...at, r: Math.hypot(at.x, at.y, at.z), phase };
}

/** The whole orbit as `count` + 1 points, each with the phase the planet passes it at. */
export function orbit(name, jd, count = 256) {
  const now = elementsAt(name, jd);
  return Array.from({ length: count + 1 }, (_, i) => {
    const E = (i / count) * 2 * Math.PI;
    return { ...place(now, E), phase: (E - now.e * Math.sin(E)) / (2 * Math.PI) };
  });
}

// Where each north pole points in the sky: right ascension and declination in
// degrees, from the IAU. This is what makes Saturn's rings open and close at
// the right times.
const POLES = {
  Mercury: [281.01, 61.41],
  Venus: [272.76, 67.16],
  Earth: [0, 90],
  Mars: [317.68, 52.89],
  Jupiter: [268.06, 64.5],
  Saturn: [40.59, 83.54],
  Uranus: [257.31, -15.18],
  Neptune: [299.36, 43.46],
};

/** Direction of the north pole as a unit vector in the ecliptic. */
export function pole(name) {
  const [ra, dec] = POLES[name].map((v) => v * RAD);
  const tilt = 23.4393 * RAD;
  const [x, y, z] = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  return { x, y: y * Math.cos(tilt) + z * Math.sin(tilt), z: z * Math.cos(tilt) - y * Math.sin(tilt) };
}

/** How far Saturn's rings are open towards Earth, in degrees. Zero is edge on, when they vanish. */
export function ringTilt(jd) {
  const saturn = position('Saturn', jd);
  const earth = position('Earth', jd);
  const n = pole('Saturn');
  const to = [saturn.x - earth.x, saturn.y - earth.y, saturn.z - earth.z];
  return -Math.asin((to[0] * n.x + to[1] * n.y + to[2] * n.z) / Math.hypot(...to)) / RAD;
}

/** Which way the Moon is from Earth, as an angle in the ecliptic. Three terms, good to about a degree. */
export function moonLongitude(jd) {
  const d = jd - J2000;
  const mean = 218.316 + 13.176396 * d;
  const anomaly = (134.963 + 13.064993 * d) * RAD;
  const elongation = (297.85 + 12.190749 * d) * RAD;
  const wobble = 6.289 * Math.sin(anomaly) + 1.274 * Math.sin(2 * elongation - anomaly) + 0.658 * Math.sin(2 * elongation);
  return turn((mean + wobble) * RAD) * 2 * Math.PI;
}

export function distance(a, b, jd) {
  const p = position(a, jd);
  const q = position(b, jd);
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
}

/** Angle between two bodies in Earth's sky, in degrees. The Sun counts as a body. */
export function skyAngle(a, b, jd) {
  const earth = position('Earth', jd);
  const from = (name) => {
    const p = name === 'Sun' ? { x: 0, y: 0, z: 0 } : position(name, jd);
    return [p.x - earth.x, p.y - earth.y, p.z - earth.z];
  };
  const u = from(a);
  const v = from(b);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return Math.acos(Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v)))) / RAD;
}

/** Minutes light needs to cross a distance in astronomical units. */
export const lightMinutes = (au) => (au * 499.004784) / 60;

/** Length of the planet's year in days, from how fast its mean longitude moves. */
export const yearLength = (name) => (360 / ELEMENTS[name].L[1]) * 36525;
