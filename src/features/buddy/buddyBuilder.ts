/**
 * Provenance Note (Direct Port + Modify):
 * Ported & typed from `reference/poni-frontend/js/buddy-build.js`
 * (Poni 1.7.0 · Alim AJ · Bos Digital).
 * Release Hygiene: review or replace `src/assets/buddies/*.json` creative recipes
 * before public MIT release unless explicit permission is granted.
 */
import * as THREE from "three";

export const FORMAT = 1;
export const LIMITS = {
  parts: 400,
  depth: 4,
  segments: 64,
  vertices: 250_000,
  palettes: 12,
  colors: 32,
  flags: 8,
  ears: 4,
  eyes: 8,
} as const;

export interface EarRig {
  rest: number;
  twitch: number;
  pet: number;
  joy: number;
  sad: number;
  flop: boolean;
}

export interface BuddyRig {
  y: number;
  turn: number;
  gain: number;
  tilt: number;
  ears: EarRig;
  hit: [number, number, number, number];
}

export const BASE_RIG: BuddyRig = {
  y: -0.22,
  turn: 0.7,
  gain: 1.1,
  tilt: 0,
  ears: {
    rest: -0.42,
    twitch: -0.35,
    pet: -0.15,
    joy: 0.18,
    sad: -0.45,
    flop: false,
  },
  hit: [0.18, 0.22, 0.82, 0.92],
};

export const VIEW = 2 * 7.4 * Math.tan(Math.PI / 12);
export const VOICES = ["cat", "dog", "owl", "plain"] as const;
export type BuddyVoice = (typeof VOICES)[number];

type ColorRef = string | string[];

interface NormalizedPart {
  shape: string;
  name?: string;
  pos: [number, number, number];
  rot: [number, number, number];
  scale: [number, number, number];
  onHead?: [number, number, number];
  spin: number;
  if?: string[];
  unless?: string[];
  role?: "ear" | "tongue";
  args?: number[];
  color?: ColorRef;
  mat?: "toon" | "flat";
  opacity?: number;
  outline?: { k: number; color: ColorRef };
  parts?: NormalizedPart[];
  size?: [number, number];
  iris?: ColorRef;
  round?: boolean;
  white?: ColorRef;
  pupil?: ColorRef;
  rim?: ColorRef;
  mirror?: Partial<NormalizedPart>;
}

export interface NormalizedPalette {
  name: string;
  colors: Record<string, string>;
  flags: string[];
}

export interface BuddyRecipe {
  format: number;
  id: string;
  name: string;
  author: string;
  version: string;
  licence: string;
  voice: BuddyVoice;
  headSize: [number, number, number];
  rig: BuddyRig;
  palettes: Record<string, NormalizedPalette>;
  default: string;
  parts: NormalizedPart[];
}

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (cur: number, target: number, k: number) =>
  cur + (target - cur) * k;
const neg = (v: number) => (v === 0 ? 0 : -v);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

type ArgSpec = ReadonlyArray<readonly [keyof typeof RANGE, number]>;
const ARGS: Record<string, ArgSpec> = {
  sphere: [
    ["L", 1],
    ["S", 48],
    ["S2", 32],
    ["A", 0],
    ["R", TAU],
    ["A", 0],
    ["R", Math.PI],
  ],
  cone: [
    ["L", 1],
    ["L", 1],
    ["S", 32],
    ["S1", 1],
  ],
  capsule: [
    ["L", 1],
    ["L", 1],
    ["S1", 4],
    ["S", 8],
    ["S1", 1],
  ],
  cylinder: [
    ["Z", 1],
    ["Z", 1],
    ["L", 1],
    ["S", 32],
    ["S1", 1],
  ],
  torus: [
    ["L", 1],
    ["L", 0.4],
    ["S", 12],
    ["S", 48],
    ["R", TAU],
  ],
  circle: [
    ["L", 1],
    ["S", 32],
    ["A", 0],
    ["R", TAU],
  ],
  box: [
    ["L", 1],
    ["L", 1],
    ["L", 1],
    ["S1", 1],
    ["S1", 1],
    ["S1", 1],
  ],
};

const RANGE = {
  L: [0.001, 4],
  Z: [0, 4],
  S: [3, LIMITS.segments],
  S1: [1, LIMITS.segments],
  S2: [2, LIMITS.segments],
  A: [-TAU, TAU],
  R: [0.01, TAU],
} as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
const KEY = /^[A-Za-z][A-Za-z0-9]{0,23}$/;

class BadRecipe extends Error {}
function fail(path: string, why: string): never {
  throw new BadRecipe(`${path}: ${why}`);
}
const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function num(
  v: unknown,
  path: string,
  lo: number,
  hi: number,
  def?: number,
): number {
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "number" || !Number.isFinite(v)) {
    fail(path, "should be a number");
  }
  return clamp(v as number, lo, hi);
}

function vec<T extends number[]>(
  v: unknown,
  path: string,
  lo: number,
  hi: number,
  def: T,
): T {
  if (v === undefined) return def.slice() as T;
  if (!Array.isArray(v) || v.length !== def.length) {
    fail(path, `should be ${def.length} numbers`);
  }
  return (v as unknown[]).map((x, i) => num(x, `${path}[${i}]`, lo, hi)) as T;
}

function text(v: unknown, path: string, max: number, def?: string): string {
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "string" || !v.trim()) fail(path, "should be text");
  const trimmed = (v as string).trim();
  if (trimmed.length > max) fail(path, `max ${max} chars`);
  return trimmed;
}

function bool(v: unknown, path: string, def: boolean): boolean {
  if (v === undefined) return def;
  if (typeof v !== "boolean") fail(path, "should be boolean");
  return v as boolean;
}

function colorRef(v: unknown, path: string): ColorRef {
  const list = Array.isArray(v) ? v : [v];
  if (!list.length || list.length > 4) fail(path, "1..4 colors");
  for (const c of list) {
    if (typeof c !== "string" || !(HEX.test(c) || KEY.test(c))) {
      fail(path, "invalid color ref");
    }
  }
  return Array.isArray(v) ? (list as string[]).slice() : (v as string);
}

function namesRef(v: unknown, path: string): string[] {
  const list = Array.isArray(v) ? v : [v];
  if (!list.length || list.length > 4) fail(path, "1..4 names");
  for (const c of list) {
    if (typeof c !== "string" || !KEY.test(c)) fail(path, "invalid key name");
  }
  return (list as string[]).slice();
}

function geometryArgs(shape: string, v: unknown, path: string): number[] {
  const spec = ARGS[shape];
  const raw = v === undefined ? [] : v;
  if (!Array.isArray(raw) || raw.length > spec.length) {
    fail(path, "invalid args length");
  }
  return spec.map(([kind, def], i) => {
    const [lo, hi] = RANGE[kind];
    const val = num(raw[i], `${path}[${i}]`, lo, hi, def);
    return kind[0] === "S" ? Math.round(val) : val;
  });
}

function parsePart(
  raw: unknown,
  path: string,
  depth: number,
): NormalizedPart {
  if (!isObj(raw)) fail(path, "must be object");
  const obj = raw as Record<string, unknown>;
  const shape = String(obj.shape || "");
  const kind =
    shape === "group"
      ? "group"
      : shape === "eye"
        ? "eye"
        : has(ARGS, shape)
          ? "mesh"
          : null;
  if (!kind) fail(`${path}.shape`, "unsupported shape");

  const p: NormalizedPart = {
    shape,
    pos: vec(obj.pos, `${path}.pos`, -4, 4, [0, 0, 0]),
    rot: vec(obj.rot, `${path}.rot`, -7, 7, [0, 0, 0]),
    scale:
      typeof obj.scale === "number"
        ? [
            num(obj.scale, `${path}.scale`, 0.001, 4),
            num(obj.scale, `${path}.scale`, 0.001, 4),
            num(obj.scale, `${path}.scale`, 0.001, 4),
          ]
        : vec(obj.scale, `${path}.scale`, 0.001, 4, [1, 1, 1]),
    spin: num(obj.spin, `${path}.spin`, -7, 7, 0),
  };

  if (obj.name !== undefined) p.name = text(obj.name, `${path}.name`, 40);
  if (obj.onHead !== undefined) {
    const onHead = vec<[number, number, number]>(
      obj.onHead,
      `${path}.onHead`,
      -4,
      4,
      [0, 0, 0],
    );
    onHead[2] = clamp(onHead[2], -0.5, 0.5);
    p.onHead = onHead;
  }
  if (obj.if !== undefined) p.if = namesRef(obj.if, `${path}.if`);
  if (obj.unless !== undefined) p.unless = namesRef(obj.unless, `${path}.unless`);
  if (obj.role === "ear" || obj.role === "tongue") p.role = obj.role;

  if (kind === "mesh") {
    p.args = geometryArgs(shape, obj.args, `${path}.args`);
    p.color = colorRef(obj.color, `${path}.color`);
    p.mat = obj.mat === "flat" ? "flat" : "toon";
    p.opacity = num(obj.opacity, `${path}.opacity`, 0, 1, 1);
    if (obj.outline === true) {
      p.outline = { k: 1.03, color: "line" };
    } else if (isObj(obj.outline)) {
      p.outline = {
        k: num(obj.outline.k, `${path}.outline.k`, 1, 1.5, 1.03),
        color:
          obj.outline.color === undefined
            ? "line"
            : colorRef(obj.outline.color, `${path}.outline.color`),
      };
    }
  } else if (kind === "eye") {
    p.size = vec<[number, number]>(
      obj.size,
      `${path}.size`,
      0.02,
      1,
      [0.28, 0.32],
    );
    p.iris = colorRef(obj.iris, `${path}.iris`);
    p.round = bool(obj.round, `${path}.round`, false);
    p.white =
      obj.white === undefined ? "#ffffff" : colorRef(obj.white, `${path}.white`);
    p.pupil =
      obj.pupil === undefined ? "#101014" : colorRef(obj.pupil, `${path}.pupil`);
    p.rim =
      obj.rim === undefined ? "#141418" : colorRef(obj.rim, `${path}.rim`);
  } else {
    if (depth >= LIMITS.depth) fail(path, "group too deep");
    if (!Array.isArray(obj.parts)) fail(`${path}.parts`, "must be array");
    p.parts = (obj.parts as unknown[]).map((c, i) =>
      parsePart(c, `${path}.parts[${i}]`, depth + 1),
    );
  }

  if (obj.mirror === true) {
    p.mirror = {};
  } else if (isObj(obj.mirror)) {
    const twin = parsePart(
      { ...obj, ...(obj.mirror as object), mirror: undefined },
      `${path}.mirror`,
      depth,
    );
    const mirrorDiff: Partial<NormalizedPart> = {};
    for (const k of Object.keys(obj.mirror)) {
      (mirrorDiff as Record<string, unknown>)[k] = (
        twin as unknown as Record<string, unknown>
      )[k];
    }
    p.mirror = mirrorDiff;
  }

  return p;
}

export function validateRecipe(
  input: unknown,
): { ok: true; recipe: BuddyRecipe } | { ok: false; error: string } {
  try {
    const raw = typeof input === "string" ? JSON.parse(input) : input;
    if (!isObj(raw)) fail("recipe", "must be object");
    const obj = raw as Record<string, unknown>;
    if (obj.format !== FORMAT) fail("format", "unsupported format");

    const rawRig = isObj(obj.rig) ? obj.rig : {};
    const rawEars = isObj(rawRig.ears) ? rawRig.ears : {};
    const rig: BuddyRig = {
      y: num(rawRig.y, "rig.y", -1, 1, BASE_RIG.y),
      turn: num(rawRig.turn, "rig.turn", 0, 2, BASE_RIG.turn),
      gain: num(rawRig.gain, "rig.gain", 0, 4, BASE_RIG.gain),
      tilt: num(rawRig.tilt, "rig.tilt", 0, 1, BASE_RIG.tilt),
      ears: {
        rest: num(rawEars.rest, "rig.ears.rest", -3.2, 3.2, BASE_RIG.ears.rest),
        twitch: num(
          rawEars.twitch,
          "rig.ears.twitch",
          -3.2,
          3.2,
          BASE_RIG.ears.twitch,
        ),
        pet: num(rawEars.pet, "rig.ears.pet", -3.2, 3.2, BASE_RIG.ears.pet),
        joy: num(rawEars.joy, "rig.ears.joy", -3.2, 3.2, BASE_RIG.ears.joy),
        sad: num(rawEars.sad, "rig.ears.sad", -3.2, 3.2, BASE_RIG.ears.sad),
        flop: bool(rawEars.flop, "rig.ears.flop", false),
      },
      hit: vec(rawRig.hit, "rig.hit", 0, 1, BASE_RIG.hit),
    };

    if (!isObj(obj.palettes)) fail("palettes", "must be object");
    const palettes: Record<string, NormalizedPalette> = {};
    for (const [key, val] of Object.entries(obj.palettes as object)) {
      if (!isObj(val) || !isObj(val.colors)) fail(`palettes.${key}`, "invalid");
      const colors: Record<string, string> = {};
      for (const [ck, cv] of Object.entries(val.colors as object)) {
        if (typeof cv === "string" && HEX.test(cv)) {
          colors[ck] = cv.toLowerCase();
        }
      }
      palettes[key] = {
        name: text(val.name, `palettes.${key}.name`, 40, key),
        colors,
        flags: Array.isArray(val.flags) ? val.flags.map(String) : [],
      };
    }

    const paletteKeys = Object.keys(palettes);
    const defaultKey =
      typeof obj.default === "string" && paletteKeys.includes(obj.default)
        ? obj.default
        : paletteKeys[0];

    const voice = VOICES.includes(obj.voice as BuddyVoice)
      ? (obj.voice as BuddyVoice)
      : "plain";

    const recipe: BuddyRecipe = {
      format: FORMAT,
      id: text(obj.id, "id", 40),
      name: text(obj.name, "name", 40),
      author: text(obj.author, "author", 60, "Tonznook"),
      version: text(obj.version, "version", 20, "1.0.0"),
      licence: typeof obj.licence === "string" ? obj.licence : "",
      voice,
      headSize: vec(obj.headSize, "headSize", 0.1, 4, [1, 1, 1]),
      rig,
      palettes,
      default: defaultKey,
      parts: Array.isArray(obj.parts)
        ? (obj.parts as unknown[]).map((p, i) =>
            parsePart(p, `parts[${i}]`, 0),
          )
        : fail("parts", "must be array"),
    };

    return { ok: true, recipe };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid recipe",
    };
  }
}

function mirrorOf(p: NormalizedPart): NormalizedPart {
  const m: NormalizedPart = {
    ...p,
    pos: [neg(p.pos[0]), p.pos[1], p.pos[2]],
    rot: [p.rot[0], neg(p.rot[1]), neg(p.rot[2])],
    spin: neg(p.spin),
    mirror: undefined,
  };
  if (p.onHead) m.onHead = [neg(p.onHead[0]), p.onHead[1], p.onHead[2]];
  if (p.parts) {
    m.parts = p.parts.map((c) => ({ ...mirrorOf(c), mirror: c.mirror }));
  }
  return m;
}

function* expand(parts: NormalizedPart[]): Generator<NormalizedPart> {
  for (const p of parts) {
    yield p;
    if (p.mirror) yield { ...mirrorOf(p), ...p.mirror };
  }
}

function shows(p: NormalizedPart, P: NormalizedPalette): boolean {
  const hasKey = (k: string) => has(P.colors, k) || P.flags.includes(k);
  return (
    (!p.if || p.if.every(hasKey)) && (!p.unless || !p.unless.some(hasKey))
  );
}

function resolveColor(
  ref: ColorRef | undefined,
  P: NormalizedPalette,
): number {
  if (!ref) return 0xffffff;
  const arr = Array.isArray(ref) ? ref : [ref];
  for (const c of arr) {
    if (c.startsWith("#")) return parseInt(c.slice(1), 16);
    if (has(P.colors, c)) return parseInt(P.colors[c].slice(1), 16);
  }
  return 0xffffff;
}

function createToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([90, 170, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function onHeadTransform(
  x: number,
  y: number,
  a: number,
  b: number,
  c: number,
  out: number,
): { pos: [number, number, number]; rot: [number, number, number] } {
  const z = c * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - (y / b) ** 2));
  const n = new THREE.Vector3(x / (a * a), y / (b * b), z / (c * c)).normalize();
  const ry = Math.asin(clamp(n.x, -1, 1));
  return {
    pos: [x + n.x * out, y + n.y * out, z + n.z * out],
    rot: [Math.asin(clamp(-n.y / Math.max(0.001, Math.cos(ry)), -1, 1)), ry, 0],
  };
}

interface EyeUserData {
  iris: THREE.Group;
  pupil: THREE.Mesh;
  round: boolean;
  reach: number;
  base: THREE.Vector3;
  sy: number;
}

export interface BuiltBuddy {
  group: THREE.Group;
  head: THREE.Group;
  eyes: THREE.Group[];
  ears: THREE.Object3D[];
  tongue: THREE.Mesh | null;
  rig: BuddyRig;
  palette: string;
  voice: BuddyVoice;
}

export function buildBuddy(
  recipe: BuddyRecipe,
  paletteKey?: string,
): BuiltBuddy {
  const key =
    paletteKey && has(recipe.palettes, paletteKey) ? paletteKey : recipe.default;
  const P = recipe.palettes[key];
  const grad = createToonGradient();
  const mats = new Map<string, THREE.Material>();

  const getMaterial = (
    kind: "toon" | "flat",
    color: number,
    opacity = 1,
    back = false,
  ) => {
    const id = `${kind}|${color}|${opacity}|${back}`;
    const existing = mats.get(id);
    if (existing) return existing;
    const mat =
      kind === "toon"
        ? new THREE.MeshToonMaterial({
            color,
            gradientMap: grad,
            transparent: opacity < 1,
            opacity,
            side: back ? THREE.BackSide : THREE.FrontSide,
          })
        : new THREE.MeshBasicMaterial({
            color,
            transparent: opacity < 1,
            opacity,
            side: back ? THREE.BackSide : THREE.FrontSide,
          });
    mats.set(id, mat);
    return mat;
  };

  const geos = new Map<string, THREE.BufferGeometry>();
  const getGeometry = (shape: string, a: number[]): THREE.BufferGeometry => {
    const id = `${shape}:${a.join(",")}`;
    const existing = geos.get(id);
    if (existing) return existing;

    let geo: THREE.BufferGeometry;
    switch (shape) {
      case "sphere":
        geo = new THREE.SphereGeometry(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
        break;
      case "cone":
        geo = new THREE.ConeGeometry(a[0], a[1], a[2], a[3]);
        break;
      case "capsule":
        geo = new THREE.CapsuleGeometry(a[0], a[1], a[2], a[3], a[4]);
        break;
      case "cylinder":
        geo = new THREE.CylinderGeometry(a[0], a[1], a[2], a[3], a[4]);
        break;
      case "torus":
        geo = new THREE.TorusGeometry(a[0], a[1], a[2], a[3], a[4]);
        break;
      case "circle":
        geo = new THREE.CircleGeometry(a[0], a[1], a[2], a[3]);
        break;
      default:
        geo = new THREE.BoxGeometry(a[0], a[1], a[2], a[3], a[4], a[5]);
        break;
    }
    geos.set(id, geo);
    return geo;
  };

  const sphereGeo = () =>
    getGeometry(
      "sphere",
      ARGS.sphere.map(([, def]) => def),
    );

  const place = (o: THREE.Object3D, p: NormalizedPart) => {
    if (p.onHead) {
      const h = onHeadTransform(
        p.onHead[0],
        p.onHead[1],
        recipe.headSize[0],
        recipe.headSize[1],
        recipe.headSize[2],
        p.onHead[2],
      );
      o.position.set(h.pos[0], h.pos[1], h.pos[2]);
      o.rotation.set(h.rot[0], h.rot[1], h.rot[2]);
    } else {
      o.position.set(p.pos[0], p.pos[1], p.pos[2]);
      o.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
    }
    o.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    if (p.spin) o.rotateZ(p.spin);
  };

  const addOutline = (m: THREE.Mesh, k: number, mat: THREE.Material) => {
    const o = new THREE.Mesh(m.geometry, mat);
    o.scale.setScalar(k);
    m.add(o);
    return m;
  };

  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    return m;
  };

  const head = new THREE.Group();
  const eyes: THREE.Group[] = [];
  const ears: THREE.Object3D[] = [];
  let tongue: THREE.Mesh | null = null;

  const makeEye = (p: NormalizedPart): THREE.Group => {
    const [w, h] = p.size ?? [0.28, 0.32];
    const e = new THREE.Group();
    place(e, p);
    const white = addOutline(
      makeMesh(
        sphereGeo(),
        getMaterial("flat", resolveColor(p.white, P)),
        [0, 0, 0],
        [w, h, 0.14],
      ),
      1.1,
      getMaterial("flat", resolveColor(p.rim, P), 1, true),
    );
    const ir = new THREE.Group();
    ir.add(
      makeMesh(
        sphereGeo(),
        getMaterial("flat", resolveColor(p.iris, P)),
        [0, 0, 0.07],
        [w * 0.82, h * 0.84, 0.09],
      ),
    );
    const pupil = makeMesh(
      sphereGeo(),
      getMaterial("flat", resolveColor(p.pupil, P)),
      [0, 0, 0.13],
      p.round ? [w * 0.46, h * 0.46, 0.05] : [w * 0.43, h * 0.66, 0.05],
    );
    ir.add(pupil);
    ir.add(
      makeMesh(
        sphereGeo(),
        getMaterial("flat", 0xffffff),
        [w * 0.29, h * 0.31, 0.18],
        [w * 0.21, w * 0.21, 0.02],
      ),
    );
    ir.add(
      makeMesh(
        sphereGeo(),
        getMaterial("flat", 0xffffff),
        [-w * 0.25, -h * 0.28, 0.18],
        [w * 0.11, w * 0.11, 0.01],
      ),
    );
    e.add(white, ir);
    const ud: EyeUserData = {
      iris: ir,
      pupil,
      round: Boolean(p.round),
      reach: w / 0.28,
      base: pupil.scale.clone(),
      sy: e.scale.y,
    };
    e.userData = ud;
    eyes.push(e);
    return e;
  };

  const makePart = (p: NormalizedPart): THREE.Object3D => {
    if (p.shape === "eye") return makeEye(p);
    let obj: THREE.Object3D;
    if (p.shape === "group") {
      const grp = new THREE.Group();
      place(grp, p);
      for (const child of expand(p.parts ?? [])) {
        if (shows(child, P)) grp.add(makePart(child));
      }
      obj = grp;
    } else {
      const mesh = new THREE.Mesh(
        getGeometry(p.shape, p.args ?? [1]),
        getMaterial(
          p.mat ?? "toon",
          resolveColor(p.color, P),
          p.opacity ?? 1,
        ),
      );
      place(mesh, p);
      if (p.outline) {
        addOutline(
          mesh,
          p.outline.k,
          getMaterial("flat", resolveColor(p.outline.color, P), 1, true),
        );
      }
      obj = mesh;
    }

    if (p.role === "ear") {
      const side = (p.onHead ? p.onHead[0] : p.pos[0]) < 0 ? -1 : 1;
      obj.rotation.z = side * recipe.rig.ears.rest;
      obj.userData.side = side;
      obj.userData.v = 0;
      ears.push(obj);
    }
    if (p.role === "tongue" && obj instanceof THREE.Mesh) {
      obj.userData.y = obj.scale.y;
      tongue = obj;
    }
    return obj;
  };

  for (const p of expand(recipe.parts)) {
    if (shows(p, P)) head.add(makePart(p));
  }

  const group = new THREE.Group();
  group.add(head);
  group.position.y = recipe.rig.y;

  return {
    group,
    head,
    eyes,
    ears,
    tongue,
    rig: recipe.rig,
    palette: key,
    voice: recipe.voice,
  };
}

export function createBuddyStage(b: BuiltBuddy): THREE.Scene {
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.5, 3, 5);
  scene.add(key, b.group);
  return scene;
}

export function createBuddyCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0, 0.2, 7.4);
  cam.lookAt(0, 0.15, 0);
  return cam;
}

export function disposeBuddyScene(scene: THREE.Scene) {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshToonMaterial && m.gradientMap) {
          m.gradientMap.dispose();
        }
        m.dispose();
      }
    }
  });
}

export interface BuddyLookState {
  yaw: number;
  pitch: number;
  ex: number;
  ey: number;
  pupil: number;
  lid: number;
  tilt: number;
  sway: number;
  headY?: number;
}

export const createInitialLook = (): BuddyLookState => ({
  yaw: 0,
  pitch: 0,
  ex: 0,
  ey: 0,
  pupil: 0.55,
  lid: 1,
  tilt: 0,
  sway: 0,
});

export interface PoseInput {
  t: number;
  at: { x: number; y: number } | null;
  idle: boolean;
  sway: boolean;
  thinking: boolean;
  sad: boolean;
  music: boolean;
  near: boolean;
  petted: boolean;
  blink: boolean;
  squint: boolean;
  hop: number;
  twitch: number;
}

export function computeBuddyHeading(
  rig: Pick<BuddyRig, "gain" | "turn">,
  look: { yaw: number; pitch: number },
  at: { x: number; y: number } | null | undefined,
): { yaw: number; pitch: number } {
  return {
    yaw: at ? clamp(Math.atan(at.x / 600) * rig.gain, -rig.turn, rig.turn) : look.yaw,
    pitch: at ? clamp(Math.atan(at.y / 1100) * 0.8, -0.2, 0.3) : look.pitch,
  };
}

export function poseBuddy(
  b: BuiltBuddy,
  look: BuddyLookState,
  d: PoseInput,
): number[] {
  const { head, eyes, ears, tongue, rig } = b;
  const t = d.t;

  const heading = computeBuddyHeading(rig, look, d.at);
  let aimYaw = heading.yaw;
  let aimPitch = heading.pitch;
  if (d.idle) {
    aimYaw = 0;
    aimPitch = 0.28;
  }
  if (d.thinking) {
    aimYaw = 0.3;
    aimPitch = -0.16;
  }
  if (d.sad) {
    aimYaw *= 0.3;
    aimPitch = 0.24;
  }

  look.yaw = ease(look.yaw, aimYaw, 0.14);
  look.pitch = ease(look.pitch, aimPitch, 0.14);
  look.ex = ease(
    look.ex,
    d.idle
      ? 0
      : d.thinking
        ? 0.02 + Math.sin(t / 520) * 0.05
        : d.at
          ? clamp(d.at.x / 240, -1, 1) * 0.065
          : look.ex,
    0.25,
  );
  look.ey = ease(
    look.ey,
    d.idle
      ? 0
      : d.thinking
        ? 0.06
        : d.at
          ? -clamp(d.at.y / 240, -1, 1) * 0.06
          : look.ey,
    0.25,
  );
  look.pupil = ease(look.pupil, d.near || d.petted ? 1.55 : 0.6, 0.12);
  look.tilt = ease(
    look.tilt,
    rig.tilt && d.near && !d.petted && !d.idle && !d.thinking
      ? rig.tilt * (d.at && d.at.x < 0 ? 1 : -1)
      : 0,
    0.08,
  );

  let lid = d.blink ? 0.08 : 1;
  if (d.idle) lid = 0.06;
  else if (d.squint) lid = 0.3;
  look.lid = ease(look.lid, lid, lid < look.lid ? 0.55 : 0.3);
  look.sway = ease(look.sway, d.sway ? Math.sin(t / 900) * 0.05 : 0, 0.2);

  head.rotation.y = look.yaw;
  head.rotation.x = look.pitch;
  head.rotation.z = -look.yaw * 0.18 + look.tilt + look.sway;

  if (d.thinking) {
    head.rotation.z += Math.sin(t / 380) * 0.09;
    head.position.y = Math.abs(Math.sin(t / 380)) * 0.04;
  } else if (d.music) {
    head.rotation.z += Math.sin((t / 1000) * Math.PI * 2 * 1.9) * 0.07;
    head.position.y = Math.abs(Math.sin((t / 1000) * Math.PI * 2 * 1.9)) * 0.06;
  } else {
    head.position.y = ease(head.position.y, d.idle ? -0.06 : 0, 0.1);
  }

  const hop = d.hop >= 0;
  if (hop) head.position.y = Math.sin(d.hop * Math.PI) * 0.2;

  for (const e of eyes) {
    const u = e.userData as EyeUserData;
    e.scale.y = u.sy * look.lid;
    u.iris.position.x = look.ex * u.reach;
    u.iris.position.y = look.ey * u.reach;
    if (!u.round) {
      u.pupil.scale.x = 0.11 * look.pupil * u.reach;
    } else {
      const k = 0.8 + (look.pupil - 0.6) * 0.3;
      u.pupil.scale.set(u.base.x * k, u.base.y * k, u.base.z);
    }
  }

  const E = rig.ears;
  const bounce = head.position.y - (look.headY ?? head.position.y);
  look.headY = head.position.y;
  ears.forEach((ear, i) => {
    const side = (ear.userData.side as number) || 1;
    const target =
      side *
      (E.rest +
        (d.twitch === i ? E.twitch : 0) +
        (d.petted ? E.pet : 0) +
        (hop ? E.joy : 0) +
        (d.sad ? E.sad : 0));
    if (!E.flop) {
      ear.rotation.z = ease(ear.rotation.z, target, 0.35);
      return;
    }
    const prevV = (ear.userData.v as number) || 0;
    const nextV =
      prevV * 0.8 +
      (target - head.rotation.z * 0.85 - look.yaw * 0.35 - ear.rotation.z) *
        0.16 -
      side * bounce * 3;
    ear.userData.v = nextV;
    ear.rotation.z += nextV;
  });

  if (tongue) {
    const happy = d.petted || hop || d.music;
    const baseY = (tongue.userData.y as number) || 0.14;
    tongue.scale.y =
      baseY * (d.idle ? 0.55 : happy ? 1 + Math.sin(t / 70) * 0.14 : 1);
  }

  return [
    look.yaw,
    look.pitch,
    look.ex,
    look.ey,
    look.pupil,
    look.lid,
    look.tilt,
    head.rotation.z,
    head.position.y,
    tongue ? tongue.scale.y : 0,
    ...ears.map((e) => e.rotation.z),
  ];
}
