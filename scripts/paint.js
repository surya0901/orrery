/**
 * Paints the planet textures into public/textures. Run with `npm run textures`.
 *
 * Earth's coastlines are real (Natural Earth, public domain). Everything else
 * is noise shaped to look like the planet: the belts of Jupiter sit at about
 * the right latitudes, but no crater here has a name.
 */
import { writeFileSync, readFileSync } from 'node:fs';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const W = 1536;
const H = W / 2;
const OUT = new URL('../public/textures/', import.meta.url);

// ---------- noise on the sphere, so there is no seam at the edge of the map ----------
const table = new Uint8Array(512);
{
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 512; i++) table[i] = order[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const slope = (h, x, y, z) => {
  const u = h & 8 ? y : x;
  const v = h & 4 ? (h & 2 ? x : z) : h & 8 ? z : y;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
function noise(x, y, z) {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  x -= X;
  y -= Y;
  z -= Z;
  const [u, v, w] = [fade(x), fade(y), fade(z)];
  const at = (i, j, k) => slope(table[table[table[(X + i) & 255] + ((Y + j) & 255)] + ((Z + k) & 255)], x - i, y - j, z - k);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v),
    w,
  );
}
/** Layered noise, roughly -1 to 1. */
function layers(x, y, z, count) {
  let total = 0;
  let size = 0.5;
  for (let i = 0; i < count; i++) {
    total += noise(x, y, z) * size;
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    size *= 0.5;
  }
  return total * 1.6;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** Colour from a list of [position, colour] stops. */
const ramp = (stops) => {
  const list = stops.map(([at, colour]) => [at, hex(colour)]);
  return (v) => {
    if (v <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) if (v <= list[i][0]) return blend(list[i - 1][1], list[i][1], step(list[i - 1][0], list[i][0], v));
    return list.at(-1)[1];
  };
};

function paint(name, pixel) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++) {
    const lat = 90 - ((j + 0.5) / H) * 180;
    const flat = Math.cos((lat * Math.PI) / 180);
    const y = Math.sin((lat * Math.PI) / 180);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W) * 360 - 180;
      const x = flat * Math.cos((lon * Math.PI) / 180);
      const z = flat * Math.sin((lon * Math.PI) / 180);
      const [r, g, b] = pixel(x, y, z, lat, lon, i, j);
      data.set([r, g, b, 255], (j * W + i) * 4);
    }
  }
  const canvas = createCanvas(W, H);
  canvas.getContext('2d').putImageData(new ImageData(data, W, H), 0, 0);
  writeFileSync(new URL(`${name}.jpg`, OUT), canvas.toBuffer('image/jpeg', 84));
  console.log('painted', name);
}

// ---------- craters, shared by Mercury and the Moon ----------
function craters(count, seed) {
  let s = seed;
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const list = Array.from({ length: count }, () => {
    const y = next() * 2 - 1;
    const a = next() * 2 * Math.PI;
    const f = Math.sqrt(1 - y * y);
    return { x: f * Math.cos(a), y, z: f * Math.sin(a), r: 0.008 + 0.075 * next() ** 7, fresh: next() ** 6 };
  });
  return (x, y, z) => {
    let light = 0;
    for (const c of list) {
      const d2 = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2;
      const reach = c.fresh > 0.5 ? c.r * 5 : c.r * 1.35;
      if (d2 > reach * reach) continue;
      const d = Math.sqrt(d2) / c.r;
      // Lit from the west: the near wall of the hollow falls in shadow, the far wall catches the light.
      const east = ((x - c.x) * -z + (z - c.z) * x) / (c.r * (Math.hypot(x, z) + 0.05));
      if (d < 1.12) light += 0.2 * east * step(1.12, 0.8, d) - 0.07 * (1 - Math.min(1, d) ** 4);
      light += (0.05 - 0.13 * east) * Math.exp(-(((d - 1.08) / 0.12) ** 2));
      // A young crater still has its bright splash around it.
      if (c.fresh > 0.5) light += 0.28 * Math.exp(-d * 0.9) * (0.6 + 0.8 * Math.abs(noise(x * 40, y * 40, z * 40)));
    }
    return light;
  };
}

const wanted = process.argv.slice(2);
const want = (name) => !wanted.length || wanted.includes(name);

if (want('mercury')) {
  const pits = craters(900, 11);
  const tone = ramp([[0, '#4c4742'], [0.5, '#8b837a'], [1, '#d8cfc2']]);
  paint('mercury', (x, y, z) => tone(0.45 + layers(x * 3, y * 3, z * 3, 6) * 0.35 + pits(x, y, z)));
}

if (want('moon')) {
  const pits = craters(700, 29);
  const tone = ramp([[0, '#3d3d40'], [0.5, '#8f8e8c'], [1, '#e8e6e0']]);
  paint('moon', (x, y, z) => {
    const seas = step(0.05, 0.3, layers(x * 1.3 + 5, y * 1.3, z * 1.3, 4)) * step(-0.4, 0.5, x);
    return tone(0.58 - seas * 0.3 + layers(x * 5, y * 5, z * 5, 5) * 0.22 + pits(x, y, z) * (1 - seas * 0.6));
  });
}

if (want('venus')) {
  const tone = ramp([[0, '#b98a4b'], [0.4, '#d9b777'], [0.7, '#ecd9a8'], [1, '#f8efd3']]);
  paint('venus', (x, y, z, lat, lon) => {
    // The cloud tops are pulled into a sideways V by winds that are fastest at the equator.
    const pull = Math.abs(lat) * 0.045;
    const a = ((lon + pull * 26) * Math.PI) / 180;
    const f = Math.cos((lat * Math.PI) / 180);
    const [sx, sz] = [f * Math.cos(a), f * Math.sin(a)];
    const warp = layers(sx * 1.6, y * 4, sz * 1.6, 4);
    return tone(0.55 + layers(sx * 1.4 + warp * 0.8, y * 6 + warp, sz * 1.4, 5) * 0.55 + (Math.abs(lat) / 90) * 0.12);
  });
}

if (want('earth')) {
  const world = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-50m.json', import.meta.url)));
  const mask = createCanvas(W, H);
  const pen = mask.getContext('2d');
  const map = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]).precision(0.1);
  pen.fillStyle = '#fff';
  pen.beginPath();
  geoPath(map, pen)(feature(world, world.objects.land));
  pen.fill();
  const land = pen.getImageData(0, 0, W, H).data;
  const shallow = createCanvas(W, H);
  const soft = shallow.getContext('2d');
  soft.filter = 'blur(9px)';
  soft.drawImage(mask, 0, 0);
  const shelf = soft.getImageData(0, 0, W, H).data;

  const ground = ramp([[0, '#2f5a2c'], [0.22, '#4b7034'], [0.42, '#9b8a4e'], [0.6, '#c9a66b'], [0.78, '#8a7a4c'], [1, '#d6d3c4']]);
  paint('earth', (x, y, z, lat, lon, i, j) => {
    const at = (j * W + i) * 4;
    const isLand = land[at + 3] / 255;
    const rough = layers(x * 4, y * 4, z * 4, 6);
    const off = Math.abs(lat);
    // Deserts sit near 25 degrees either side of the equator, forest at the equator and again near 50.
    const dry = Math.exp(-(((off - 24) / 9) ** 2)) * step(-0.35, 0.25, rough + 0.12);
    let soil = ground(clamp(0.1 + dry * 0.5 + rough * 0.22));
    soil = blend(soil, hex('#6f7a58'), step(48, 66, off) * 0.7);
    const greenland = lat > 60 && lon > -58 && lon < -18;
    const ice = Math.max(step(68, 78, off + rough * 6), lat < -60 ? 1 : 0, greenland ? step(60, 66, lat + rough * 5) : 0);
    soil = blend(soil, hex('#f1f4f5'), ice);
    let sea = blend(hex('#0b2a4f'), hex('#1d6a86'), clamp((shelf[at + 3] / 255) * 1.3));
    sea = blend(sea, hex('#e6eef2'), step(77, 84, lat + rough * 6));
    const surface = blend(sea, soil, isLand);
    const swirl = layers(x * 2.2, y * 3.4, z * 2.2, 3);
    const cloud = step(0.1, 0.62, layers(x * 2.6 + swirl, y * 4.6 + swirl * 0.6, z * 2.6 - swirl, 7) + 0.12 * Math.cos((lat / 90) * Math.PI * 3));
    return blend(surface, [250, 251, 252], cloud * 0.88);
  });
}

if (want('mars')) {
  const tone = ramp([[0, '#4a2a1f'], [0.3, '#7d4327'], [0.55, '#b7663a'], [0.8, '#d38c57'], [1, '#e6b483']]);
  const pits = craters(260, 5);
  paint('mars', (x, y, z, lat) => {
    const wide = layers(x * 1.5 + 9, y * 2.2, z * 1.5, 5);
    const dark = step(0.0, 0.32, wide) * step(55, 20, Math.abs(lat + 12));
    const v = 0.68 - dark * 0.42 + layers(x * 6, y * 6, z * 6, 6) * 0.26 + pits(x, y, z) * 0.35;
    const edge = layers(x * 5, y * 5, z * 5, 5) * 7;
    return blend(tone(v), [244, 240, 236], Math.max(step(77, 82, lat + edge), step(80, 85, -lat + edge)));
  });
}

if (want('jupiter')) {
  const belts = ramp([
    [-90, '#8d8078'], [-66, '#a39384'], [-54, '#c9b59b'], [-46, '#a98c70'], [-39, '#dccbb0'], [-33, '#b08c69'],
    [-28, '#e9dcc4'], [-21, '#c99d72'], [-16, '#96603d'], [-9, '#a8724a'], [-6, '#efe4cf'], [0, '#f3ead9'],
    [5, '#ecdcc0'], [8, '#8b5534'], [14, '#a56a42'], [18, '#dcc29d'], [23, '#efe3cc'], [27, '#b3895f'],
    [31, '#e2d1b4'], [38, '#c3a583'], [45, '#d6c4a9'], [54, '#aa937d'], [66, '#94857a'], [90, '#81766f'],
  ]);
  paint('jupiter', (x, y, z, lat, lon) => {
    // Stretch the noise sideways so it reads as wind, then use it to push the belts up and down.
    const lazy = layers(x * 2.5, y * 9, z * 2.5, 4);
    const fine = layers(x * 5 + lazy * 1.8, y * 26 + lazy * 2.5, z * 5 - lazy * 1.8, 6);
    let shift = lat + fine * 4.2 * step(60, 10, Math.abs(lat)) + lazy * 1.6;
    // The Great Red Spot: a turning oval at 22 degrees south.
    const dx = (((lon - 40 + 540) % 360) - 180) / 10.5;
    const dy = (lat + 22) / 6.4;
    const d = Math.hypot(dx, dy);
    if (d < 2.2) shift += Math.sign(dy) * 5 * Math.exp(-(((d - 1.15) / 0.4) ** 2));
    let colour = belts(shift);
    colour = blend(colour, [255, 250, 240], clamp(fine * 0.35));
    if (d < 1.35) {
      const swirl = noise(dx * 2.2 + Math.cos(d * 7) * 0.8, dy * 2.2 + Math.sin(d * 7) * 0.8, 3) * 0.3;
      colour = blend(colour, blend(hex('#b4502f'), hex('#d98a62'), clamp(0.3 + swirl + d * 0.35)), step(1.12, 0.86, d));
      colour = blend(colour, hex('#f3e6d0'), 0.75 * Math.exp(-(((d - 1.17) / 0.1) ** 2)));
    }
    return colour;
  });
}

if (want('saturn')) {
  const belts = ramp([
    [-90, '#a08a62'], [-60, '#c2a878'], [-40, '#d6bd8b'], [-28, '#c9aa75'], [-16, '#e3cd9f'], [-6, '#efe0ba'],
    [4, '#f0e3c0'], [12, '#d9c08e'], [22, '#e6d2a6'], [36, '#cdb382'], [52, '#bfa679'], [70, '#a99770'], [80, '#8f8a6e'], [90, '#7d806c'],
  ]);
  paint('saturn', (x, y, z, lat) => {
    const lazy = layers(x * 1.5, y * 14, z * 1.5, 4);
    return blend(belts(lat + lazy * 2.2), [255, 246, 222], clamp(layers(x * 2, y * 40, z * 2, 4) * 0.22));
  });
}

if (want('uranus')) {
  const tone = ramp([[-90, '#9fd3d8'], [0, '#a9dde1'], [40, '#b8e6e8'], [90, '#d9f2f1']]);
  paint('uranus', (x, y, z, lat) => tone(lat + layers(x, y * 8, z, 3) * 7));
}

if (want('neptune')) {
  const tone = ramp([[-90, '#6d9fd0'], [-45, '#86b4e0'], [-20, '#7aa9da'], [10, '#8fbde6'], [40, '#7facdb'], [90, '#6c9ccd']]);
  paint('neptune', (x, y, z, lat) => {
    const streak = step(0.5, 0.85, layers(x * 2.2, y * 24, z * 2.2, 5)) * step(65, 30, Math.abs(lat));
    return blend(tone(lat + layers(x * 1.5, y * 9, z * 1.5, 4) * 8), [240, 247, 252], streak * 0.8);
  });
}
