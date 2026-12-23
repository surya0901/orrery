/**
 * The A-Frame side: a `solar-system` component that owns the clock and places
 * everything, and an `orbit-view` component for the camera.
 */
import AFRAME from 'aframe';
import { BODIES } from './bodies.js';
import { PLANETS, moonLongitude, orbit, pole, position } from './kepler.js';

const { THREE } = AFRAME;

// Real spacing is hopeless on a screen: with Neptune in view, Mercury sits on
// top of the Sun. So distances are raised to a power below one, which pulls the
// far planets in but keeps their order and, more to the point, their directions.
const SQUEEZED = (au) => 6 * au ** 0.56;
const TRUE = (au) => 1.35 * au;
const size = (name) => 0.42 * BODIES[name].radius ** 0.44;
const SUN = 1.9;

const mix = (a, b, t) => a + (b - a) * t;

/** Ecliptic coordinates have z pointing north. Three.js has y pointing up. */
function toScene(p, stretch, out = new THREE.Vector3()) {
  const r = Math.hypot(p.x, p.y, p.z);
  if (!r) return out.set(0, 0, 0);
  const scale = mix(SQUEEZED(r), TRUE(r), stretch) / r;
  return out.set(p.x * scale, p.z * scale, -p.y * scale);
}

// ---------- materials ----------

/** The orbit line is brightest just behind the planet and fades over one lap. */
const trailMaterial = (colour) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { colour: { value: new THREE.Color(colour) }, now: { value: 0 }, lit: { value: 0 } },
    vertexShader: `
      attribute float phase;
      varying float v_phase;
      void main() {
        v_phase = phase;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 colour;
      uniform float now;
      uniform float lit;
      varying float v_phase;
      void main() {
        float behind = fract(now - v_phase);
        float a = 0.13 + 0.12 * lit + (0.62 + 0.25 * lit) * pow(1.0 - behind, 3.5);
        gl_FragColor = vec4(colour, a);
      }`,
  });

const sunMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 v_at;
      varying vec3 v_normal;
      varying vec3 v_eye;
      void main() {
        v_at = normalize(position);
        v_normal = normalize(normalMatrix * normal);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        v_eye = normalize(-p.xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 v_at;
      varying vec3 v_normal;
      varying vec3 v_eye;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        float t = time * 0.08;
        float n = noise(v_at * 5.0 + t) * 0.5 + noise(v_at * 13.0 - t * 1.7) * 0.3 + noise(v_at * 34.0 + t * 2.0) * 0.2;
        // The edge of the Sun really is dimmer and redder: there you see higher, cooler gas.
        float facing = clamp(dot(v_normal, v_eye), 0.0, 1.0);
        vec3 c = mix(vec3(1.0, 0.50, 0.12), vec3(1.0, 0.93, 0.70), smoothstep(0.25, 0.75, n) * 0.55 + facing * 0.5);
        gl_FragColor = vec4(c * (0.72 + 0.4 * facing), 1.0);
      }`,
  });

/** Rings with the planet's shadow falling across them. */
const ringMaterial = (planetRadius) =>
  new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { sun: { value: new THREE.Vector3(1, 0, 0) }, ball: { value: planetRadius } },
    vertexShader: `
      varying vec3 v_at;
      void main() {
        v_at = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 sun;
      uniform float ball;
      varying vec3 v_at;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float grain(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, fract(x))); }
      void main() {
        float r = length(v_at) / ball;
        // C, B and A rings with the Cassini Division between the last two, in Saturn radii.
        float c = smoothstep(1.24, 1.27, r) * (1.0 - smoothstep(1.51, 1.54, r)) * 0.28;
        float b = smoothstep(1.52, 1.56, r) * (1.0 - smoothstep(1.94, 1.96, r)) * 0.95;
        float a = smoothstep(2.02, 2.04, r) * (1.0 - smoothstep(2.26, 2.275, r)) * 0.7;
        a *= 1.0 - 0.8 * smoothstep(0.006, 0.0, abs(r - 2.214));
        float alpha = (a + b + c) * (0.72 + 0.28 * grain(r * 70.0)) * (0.8 + 0.2 * grain(r * 210.0));
        float along = dot(v_at, sun);
        float off = length(v_at - along * sun);
        float shade = along < 0.0 ? smoothstep(ball * 0.97, ball * 1.03, off) : 1.0;
        vec3 colour = mix(vec3(0.62, 0.54, 0.42), vec3(0.94, 0.87, 0.72), grain(r * 42.0) * 0.6 + b * 0.4);
        gl_FragColor = vec4(colour * mix(0.06, 1.0, shade), alpha);
      }`,
  });

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const pen = canvas.getContext('2d');
  const fill = pen.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, colour] of [[0, 'rgba(255,226,160,1)'], [0.22, 'rgba(255,196,104,.62)'], [0.36, 'rgba(255,160,70,.2)'], [0.62, 'rgba(255,130,60,.05)'], [1, 'rgba(255,120,60,0)']]) fill.addColorStop(at, colour);
  pen.fillStyle = fill;
  pen.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

const TAG = { wide: 0.144, high: 0.03 };

/** Words that keep the same size on screen however far away they are. The first line is the title. */
function words(lines, { wide, high, size = 42 }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((wide / TAG.wide) * 384);
  canvas.height = Math.round((high / TAG.high) * 80);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false, opacity: 0.8 }));
  sprite.center.set(-0.05, 0.5);
  sprite.scale.set(wide, high, 1);
  sprite.renderOrder = 5;
  const write = (text) => {
    const pen = canvas.getContext('2d');
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.textBaseline = 'middle';
    text.forEach((line, i) => {
      pen.font = `400 ${i ? size * 0.72 : size}px Jost, Futura, sans-serif`;
      pen.fillStyle = i ? 'rgba(242, 238, 228, .78)' : '#f2eee4';
      pen.fillText(line, 4, size + (i && size * 0.35 + (i - 1) * size * 0.98 + size * 0.75));
    });
    texture.needsUpdate = true;
  };
  sprite.userData.write = write;
  write(lines);
  document.fonts?.load('400 42px Jost').then(() => write(lines));
  return sprite;
}

// ---------- the solar system ----------

AFRAME.registerComponent('solar-system', {
  init() {
    this.jd = 0;
    this.stretch = 0;
    this.wantStretch = 0;
    this.shown = 1;
    this.selected = null;
    this.bodies = {};
    const root = this.el.object3D;
    const load = (name) => {
      const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name.toLowerCase()}.jpg`);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    };
    const ball = new THREE.SphereGeometry(1, 64, 40);

    // The Sun
    this.sun = new THREE.Mesh(ball, sunMaterial());
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sun.add(this.glow);
    this.glow.scale.setScalar(7.5);
    // No falloff with distance. With real falloff Neptune would get 1/900 of Earth's light and be invisible.
    const light = new THREE.PointLight('#fff4e2', 2.5, 0, 0);
    root.add(this.sun, light, new THREE.AmbientLight('#8fa6d8', 0.1));
    this.makeTarget('Sun', this.sun, SUN * 1.1);

    for (const name of PLANETS) {
      const { colour } = BODIES[name];
      const holder = new THREE.Group();
      const axis = new THREE.Group();
      const north = pole(name);
      const up = new THREE.Vector3(north.x, north.z, -north.y);
      axis.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      const globe = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ map: load(name), roughness: 1, metalness: 0 }));
      axis.add(globe);
      holder.add(axis);

      const line = new THREE.Line(new THREE.BufferGeometry(), trailMaterial(colour));
      line.frustumCulled = false;
      const tag = words([name], TAG);
      root.add(line, holder, tag);
      const body = { name, holder, axis, globe, line, tag, up, at: new THREE.Vector3() };

      if (name === 'Saturn') {
        body.rings = new THREE.Mesh(new THREE.RingGeometry(1.22, 2.3, 160, 1), ringMaterial(1));
        body.rings.rotation.x = -Math.PI / 2;
        axis.add(body.rings);
      }
      if (name === 'Earth') {
        body.moon = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ map: load('moon'), roughness: 1 }));
        body.moon.scale.setScalar(0.27);
        holder.add(body.moon);
      }
      this.bodies[name] = body;
      this.makeTarget(name, holder, Math.max(size(name) * 1.4, 0.7));
    }

    // The line of sight from Earth, for the dates when planets line up.
    this.sight = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#f4e2ac', transparent: true, opacity: 0, depthWrite: false }));
    this.sight.frustumCulled = false;
    this.sightTo = [];
    root.add(this.sight);
    this.orbitsDrawnFor = null;

    // The page's text does not follow you into a headset, so the chosen planet carries its facts with it there.
    this.facts = words([''], { wide: 0.34, high: 0.13, size: 52 });
    this.facts.visible = false;
    this.facts.center.set(-0.08, 0);
    root.add(this.facts);
  },

  /** Shrink to a model you can stand over, or back. The words must not shrink with it. */
  setModel(on) {
    this.model = on;
    const root = this.el.object3D;
    root.scale.setScalar(on ? 0.03 : 1);
    root.position.set(0, on ? 1.05 : 0, on ? -1.3 : 0);
    // Half as big again in a headset, where the pixels are coarser.
    const keep = on ? 1.5 / 0.03 : 1;
    for (const { tag } of Object.values(this.bodies)) tag.scale.set(TAG.wide * keep, TAG.high * keep, 1);
    this.facts.scale.set(0.34 * keep, 0.13 * keep, 1);
  },

  /** Invisible, larger than the planet, so a small planet is still easy to click or point at. */
  makeTarget(name, parent, radius) {
    const el = document.createElement('a-entity');
    el.classList.add('body');
    el.dataset.name = name;
    el.setObject3D('mesh', new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), new THREE.MeshBasicMaterial({ visible: false })));
    el.addEventListener('click', () => this.el.emit('pick', { name }));
    el.addEventListener('mouseenter', () => this.hover(name));
    el.addEventListener('mouseleave', () => this.hover(null));
    this.el.appendChild(el);
    (this.targets ??= {})[name] = { el, parent };
  },

  hover(name) {
    this.hovered = name;
    this.el.sceneEl.canvas?.classList.toggle('pointing', Boolean(name));
  },

  setDate(jd) {
    this.jd = jd;
  },

  setSight(names) {
    if (names.length) this.sightTo = names;
    this.sightOn = names.length > 0;
  },

  drawOrbits() {
    for (const name of PLANETS) {
      const points = orbit(name, this.jd, 360);
      const at = new Float32Array(points.length * 3);
      const phase = new Float32Array(points.length);
      const v = new THREE.Vector3();
      points.forEach((p, i) => {
        toScene(p, this.stretch, v).toArray(at, i * 3);
        phase[i] = p.phase;
      });
      const { geometry } = this.bodies[name].line;
      geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
      geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    }
    this.orbitsDrawnFor = { jd: this.jd, stretch: this.stretch };
  },

  sizeOf(name) {
    if (name === 'Sun') return mix(SUN, 0.13, this.stretch);
    return size(name) * mix(1, 0.16, this.stretch);
  },

  tick(time, delta) {
    if (!this.jd) return;
    const dt = Math.min(delta, 60) / 1000;
    this.stretch = Math.abs(this.wantStretch - this.stretch) < 0.0005 ? this.wantStretch : THREE.MathUtils.damp(this.stretch, this.wantStretch, 3.2, dt);

    // The ellipses themselves turn by a fraction of a degree a century. Redraw now and then.
    const drawn = this.orbitsDrawnFor;
    if (!drawn || drawn.stretch !== this.stretch || Math.abs(drawn.jd - this.jd) > 3650) this.drawOrbits();

    this.sun.material.uniforms.time.value = time / 1000;
    this.sun.scale.setScalar(this.sizeOf('Sun'));

    for (const name of PLANETS) {
      const body = this.bodies[name];
      const now = position(name, this.jd);
      toScene(now, this.stretch, body.at);
      body.holder.position.copy(body.at);
      const s = this.sizeOf(name);
      body.axis.scale.setScalar(s);
      // A real day would be a blur at this speed. Turn at a pace you can see, in the right direction.
      body.globe.rotation.y += dt * 0.16 * Math.sign(BODIES[name].day);
      const chosen = this.selected === name;
      const lit = chosen || this.hovered === name ? 1 : 0;
      body.line.material.uniforms.now.value = now.phase;
      body.line.material.uniforms.lit.value = THREE.MathUtils.damp(body.line.material.uniforms.lit.value, lit, 8, dt);
      body.tag.position.copy(body.at);
      body.tag.position.y += s * 1.15;
      body.tag.material.opacity = THREE.MathUtils.damp(body.tag.material.opacity, chosen ? 0 : lit ? 1 : 0.72, 8, dt);

      if (body.moon) {
        const a = moonLongitude(this.jd);
        const far = s * 2.6;
        body.moon.position.set(Math.cos(a) * far, 0, -Math.sin(a) * far);
        body.moon.scale.setScalar(s * 0.27);
      }
      if (body.rings) {
        body.rings.updateWorldMatrix(true, false);
        const sun = body.rings.material.uniforms.sun.value.copy(this.sun.getWorldPosition(new THREE.Vector3()));
        body.rings.worldToLocal(sun).normalize();
      }
    }

    this.facts.visible = Boolean(this.model && this.selected);
    if (this.facts.visible) {
      this.facts.position.copy(this.bodies[this.selected].at);
      this.facts.position.y += this.sizeOf(this.selected) * 1.2;
    }

    for (const { el, parent } of Object.values(this.targets)) el.object3D.position.copy(parent.position);

    const line = this.sight.material;
    line.opacity = THREE.MathUtils.damp(line.opacity, this.sightOn ? 0.75 : 0, 4, dt);
    if (line.opacity > 0.01) {
      const from = this.bodies.Earth.at;
      const points = this.sightTo.flatMap((name) => [from, name === 'Sun' ? new THREE.Vector3() : this.bodies[name].at]);
      this.sight.geometry.setFromPoints(points);
    }
  },
});

AFRAME.registerComponent('star-field', {
  init() {
    // Not a star map. Most stars are faint and a few are bright, with a band where the Milky Way would be.
    let seed = 20;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const count = 5200;
    const at = new Float32Array(count * 3);
    const colour = new Float32Array(count * 3);
    const big = new Float32Array(count);
    const tint = ['#ffd9b8', '#fff3e4', '#ffffff', '#dfe8ff', '#bcd0ff'].map((c) => new THREE.Color(c));
    const lean = new THREE.Euler(1.05, 0.4, 0.3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = next() * Math.PI * 2;
      const band = i % 5 < 3;
      const y = band ? (next() + next() + next() - 1.5) * 0.24 : next() * 2 - 1;
      const f = Math.sqrt(1 - y * y);
      v.set(f * Math.cos(a), y, f * Math.sin(a));
      if (band) v.applyEuler(lean);
      v.multiplyScalar(400).toArray(at, i * 3);
      const bright = next() ** (band ? 9 : 5);
      big[i] = 1.25 + 2.3 * bright;
      const c = tint[Math.floor(next() * tint.length)];
      const level = (band ? 0.3 : 0.36) + 0.64 * bright;
      colour.set([c.r * level, c.g * level, c.b * level], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geometry.setAttribute('tint', new THREE.BufferAttribute(colour, 3));
    geometry.setAttribute('big', new THREE.BufferAttribute(big, 1));
    const material = new THREE.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      uniforms: { ratio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: `
        attribute vec3 tint; attribute float big; uniform float ratio; varying vec3 v_tint;
        void main() { v_tint = tint; gl_PointSize = big * ratio * 1.25; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 v_tint;
        void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(v_tint, smoothstep(0.5, 0.15, d)); }`,
    });
    this.el.setObject3D('mesh', new THREE.Points(geometry, material));
  },
});

// ---------- the camera ----------

const OVERVIEW = { yaw: 0.5, pitch: 0.62, distance: 47 };

/**
 * Drag to turn, scroll or pinch to come closer. It glides after whatever it is
 * following. In a headset it steps aside: there the head is the camera, and the
 * whole solar system shrinks to a model floating in front of you.
 */
AFRAME.registerComponent('orbit-view', {
  schema: { system: { type: 'selector' }, eye: { type: 'selector' } },

  init() {
    this.now = { ...OVERVIEW, distance: 90, pitch: 1.1 };
    this.want = { ...OVERVIEW };
    this.target = new THREE.Vector3();
    this.aim = new THREE.Matrix4();
    this.up = new THREE.Vector3(0, 1, 0);
    this.follow = 'Sun';
    this.pointers = new Map();
    const scene = this.el.sceneEl;
    const listen = () => {
      const canvas = scene.canvas;
      canvas.addEventListener('pointerdown', (e) => {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.travel = 0;
      });
      window.addEventListener('pointermove', (e) => this.drag(e));
      for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => this.pointers.delete(e.pointerId));
      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
        },
        { passive: false },
      );
    };
    if (scene.canvas) listen();
    else scene.addEventListener('render-target-loaded', listen, { once: true });

    scene.addEventListener('enter-vr', () => {
      this.data.system.components['solar-system'].setModel(true);
      this.el.object3D.position.set(0, 0, 0);
      this.el.object3D.rotation.set(0, 0, 0);
    });
    scene.addEventListener('exit-vr', () => this.data.system.components['solar-system'].setModel(false));
    this.nudge = new THREE.Vector2();
  },

  drag(e) {
    const last = this.pointers.get(e.pointerId);
    if (!last) return;
    const others = [...this.pointers.entries()].filter(([id]) => id !== e.pointerId);
    if (others.length) {
      const [, other] = others[0];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (after > 10) this.zoom(before / after);
    } else {
      this.want.yaw -= (e.clientX - last.x) * 0.0055;
      this.want.pitch = THREE.MathUtils.clamp(this.want.pitch + (e.clientY - last.y) * 0.0045, -1.45, 1.5);
    }
    this.travel += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y);
    last.x = e.clientX;
    last.y = e.clientY;
  },

  zoom(by) {
    this.want.distance = THREE.MathUtils.clamp(this.want.distance * by, this.closest(), 130);
  },

  closest() {
    return this.data.system.components['solar-system'].sizeOf(this.follow) * 2.2;
  },

  /** Look at a body, or at everything when the name is null. */
  look(name) {
    this.follow = name ?? 'Sun';
    if (!name) {
      const back = Math.max(1, 1.25 / Math.max(this.el.sceneEl.camera.aspect, 0.45));
      Object.assign(this.want, { pitch: OVERVIEW.pitch, distance: OVERVIEW.distance * back });
      return;
    }
    const system = this.data.system.components['solar-system'];
    const room = name === 'Saturn' ? 10 : 7;
    const narrow = Math.max(1, 0.78 / this.el.sceneEl.camera.aspect);
    this.want.distance = system.sizeOf(name) * room * narrow;
    this.want.pitch = 0.24;
    if (name !== 'Sun') {
      // Stand to one side of the line to the Sun, so the planet is mostly lit with some night showing.
      const { at, up } = system.bodies[name];
      const toSun = Math.atan2(-at.x, -at.z);
      let yaw = toSun + 0.85;
      if (name === 'Saturn') {
        // Of the four places to stand, take the one that sees the rings most open.
        let best = 0;
        for (const side of [0.85, -0.85]) {
          for (const pitch of [0.32, -0.32]) {
            const a = toSun + side;
            const open = Math.abs(up.x * Math.sin(a) * Math.cos(pitch) + up.y * Math.sin(pitch) + up.z * Math.cos(a) * Math.cos(pitch));
            if (open > best) [best, yaw, this.want.pitch] = [open, a, pitch];
          }
        }
      }
      while (yaw - this.want.yaw > Math.PI) yaw -= 2 * Math.PI;
      while (yaw - this.want.yaw < -Math.PI) yaw += 2 * Math.PI;
      this.want.yaw = yaw;
    }
  },

  tick(time, delta) {
    if (this.el.sceneEl.is('vr-mode')) return;
    const dt = Math.min(delta, 60) / 1000;
    const system = this.data.system.components['solar-system'];
    const goal = this.follow === 'Sun' ? new THREE.Vector3() : system.bodies[this.follow].at;
    // Close the gap to a moving planet as a share of the distance left, so it never trails behind for long.
    this.target.lerp(goal, 1 - Math.exp(-dt * 5));
    if (this.target.distanceTo(goal) < this.now.distance * 0.02) this.target.copy(goal);
    for (const key of ['yaw', 'pitch', 'distance']) this.now[key] = THREE.MathUtils.damp(this.now[key], this.want[key], 3.4, dt);
    const { yaw, pitch, distance } = this.now;
    const eye = this.el.object3D;
    // Turn the camera a little off centre, so the scene sits clear of the words around the edge.
    // On a tall screen the words are above a planet and below the whole system.
    const wide = this.el.sceneEl.camera?.aspect > 1;
    const { nudge } = this;
    nudge.x = THREE.MathUtils.damp(nudge.x, wide ? -0.045 : this.follow === 'Sun' ? -0.1 : 0.05, 3.4, dt);
    nudge.y = wide ? 0.05 : 0;
    this.data.eye.object3D.rotation.set(nudge.x, nudge.y, 0);
    eye.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(this.target);
    // lookAt on a plain object points its front at the target. A camera looks out of its back, so build it as one.
    eye.quaternion.setFromRotationMatrix(this.aim.lookAt(eye.position, this.target, this.up));
  },
});

export { AFRAME, THREE };
