import test from 'node:test';
import assert from 'node:assert/strict';
// A separate library that is accurate to about an arcminute. Everything here is checked against it.
import * as Astronomy from 'astronomy-engine';
import * as sky from '../src/kepler.js';
import { EVENTS } from '../src/bodies.js';

const { Body, MakeTime } = Astronomy;
const day = (text) => sky.toJulian(new Date(text));
const toEcliptic = Astronomy.Rotation_EQJ_ECL();
const degrees = (a, b) => {
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  return (Math.acos(Math.min(1, dot / (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z)))) * 180) / Math.PI;
};

test("Kepler's equation is solved, even for a very stretched orbit", () => {
  for (const e of [0, 0.02, 0.2, 0.9]) {
    for (let M = 0; M < 6.28; M += 0.13) {
      const E = sky.solveKepler(M, e);
      assert.ok(Math.abs(E - e * Math.sin(E) - M) < 1e-9, `e ${e}, M ${M}`);
    }
  }
});

test('every planet is within a quarter of a degree from 1900 to 2050', () => {
  for (const name of sky.PLANETS) {
    // The elements describe the balance point of Earth and Moon, not Earth's own centre.
    const body = name === 'Earth' ? Body.EMB : Body[name];
    for (let jd = day('1900-01-01'); jd < day('2051-01-01'); jd += 211) {
      const real = Astronomy.RotateVector(toEcliptic, Astronomy.HelioVector(body, MakeTime(sky.fromJulian(jd))));
      const ours = sky.position(name, jd);
      assert.ok(degrees(real, ours) < 0.25, `${name} is off by ${degrees(real, ours)} degrees`);
      assert.ok(Math.abs(ours.r / real.Length() - 1) < 0.0025, `${name} distance`);
    }
  }
});

test('the planet sits on the orbit that is drawn for it', () => {
  const jd = day('2026-12-23');
  for (const name of sky.PLANETS) {
    const p = sky.position(name, jd);
    const line = sky.orbit(name, jd, 720);
    const i = line.findIndex((q) => q.phase >= p.phase);
    const gap = Math.hypot(line[i].x - p.x, line[i].y - p.y, line[i].z - p.z);
    assert.ok(gap < p.r * 0.012, `${name} is ${gap} from its line`);
  }
});

test('the Moon is in the right part of the sky', () => {
  for (let jd = day('1950-01-01'); jd < day('2050-01-01'); jd += 101.3) {
    const real = Astronomy.Ecliptic(Astronomy.GeoMoon(MakeTime(sky.fromJulian(jd)))).elon;
    const off = Math.abs(real - (sky.moonLongitude(jd) * 180) / Math.PI);
    assert.ok(Math.min(off, 360 - off) < 1);
  }
});

test("Saturn's rings open and close when they should", () => {
  for (let jd = day('1900-01-01'); jd < day('2050-01-01'); jd += 307) {
    const real = Astronomy.Illumination(Body.Saturn, MakeTime(sky.fromJulian(jd))).ring_tilt;
    assert.ok(Math.abs(Math.abs(real) - Math.abs(sky.ringTilt(jd))) < 0.15);
  }
  assert.ok(Math.abs(sky.ringTilt(day('2025-03-23'))) < 0.1);
});

// ---------- what the page says about each date ----------
const when = (title) => day(EVENTS.find((e) => e.title === title).at);

test('Voyager 2 left with the outer planets strung out in order', () => {
  const at = ['Jupiter', 'Saturn', 'Uranus', 'Neptune'].map((name) => {
    const p = sky.position(name, when('Voyager 2 leaves'));
    return (Math.atan2(p.y, p.x) * 180) / Math.PI + (p.y < 0 ? 360 : 0);
  });
  for (let i = 1; i < 4; i++) assert.ok(at[i] > at[i - 1] && at[i] - at[i - 1] < 90);
});

test('Mars was as close in August 2003 as it gets between 1900 and 2050', () => {
  // August 1924 came within about 20,000 km of the same distance. This method cannot split the two,
  // but nothing else in 150 years comes near.
  const jd = when('Mars at its closest');
  const gap = sky.distance('Earth', 'Mars', jd);
  assert.equal(gap.toFixed(3), '0.373');
  for (let d = day('1900-01-01'); d < day('2050-01-01'); d += 1) if (Math.abs(d - jd) > 30) assert.ok(sky.distance('Earth', 'Mars', d) > gap - 0.0003);
});

test('Venus was in front of the Sun in June 2012', () => {
  assert.ok(sky.skyAngle('Venus', 'Sun', when('Venus crosses the Sun')) < 0.267, 'inside the disc of the Sun');
});

test('Jupiter and Saturn were a tenth of a degree apart, and 4.9 AU', () => {
  const jd = when('Jupiter meets Saturn');
  assert.equal(sky.skyAngle('Jupiter', 'Saturn', jd).toFixed(1), '0.1');
  assert.equal(sky.distance('Jupiter', 'Saturn', jd).toFixed(1), '4.9');
});

test('five planets fit in 10 degrees in September 2040', () => {
  const five = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
  const jd = when('Five planets gather');
  for (const a of five) for (const b of five) assert.ok(sky.skyAngle(a, b, jd) < 10);
});
