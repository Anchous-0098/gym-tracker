// Рисует персонажа через WebGL2: скелет и движения, свет с тенью, одежда по классу, карта мышц.
// Модели Quaternius (CC0) собраны конвертером из папки gym-tracker-исходники-3d.

/** Порядок мышц в карте тела: номер в карте — место в списке плюс один. */
export const MAP_MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'quads', 'hamstrings', 'glutes', 'calves', 'traps', 'lowerback'];

const FACE = ['body-head', 'eyes', 'brows', 'lashes'];
/** Во что одет класс: части модели, цвет ткани и движение в покое. */
export const LOOKS = {
  berserk: {
    tint: '#7d1f1c', idle: 'guard', attack: 'strike',
    male: [...FACE, 'hair', 'body-torso', 'body-arms', 'body-forearms', 'body-hands', 'peasant-legs', 'ranger-boots', 'ranger-kneepads', 'ranger-bracers', 'ranger-belt', 'fur', 'axe'],
    female: [...FACE, 'hair', 'body-arms', 'body-forearms', 'body-hands', 'ranger-shirt', 'ranger-belt', 'ranger-legs', 'ranger-boots', 'ranger-kneepads', 'ranger-bracers', 'fur', 'axe'],
  },
  mage: {
    tint: '#4a35a8', idle: 'torch', attack: 'cast',
    male: [...FACE, 'hair', 'body-hands', 'ranger-hood', 'ranger-shirt', 'ranger-sleeves', 'ranger-belt', 'peasant-boots', 'robe', 'staff'],
    female: [...FACE, 'hair', 'body-hands', 'ranger-hood', 'ranger-shirt', 'ranger-sleeves', 'ranger-belt', 'peasant-boots', 'robe', 'staff'],
  },
  archer: {
    tint: null, idle: 'torch', attack: 'cast',
    male: [...FACE, 'hair', 'body-hands', 'ranger-hood', 'ranger-shirt', 'ranger-sleeves', 'ranger-bracers', 'ranger-pauldrons', 'ranger-belt', 'ranger-legs', 'ranger-boots', 'ranger-kneepads', 'bow', 'quiver'],
    female: [...FACE, 'hair', 'body-hands', 'ranger-hood', 'ranger-shirt', 'ranger-sleeves', 'ranger-bracers', 'ranger-pauldrons', 'ranger-belt', 'ranger-legs', 'ranger-boots', 'ranger-kneepads', 'bow', 'quiver'],
  },
};
/** На сколько метров мышца поднимается при полном росте. */
const RISE = { chest: 0.032, back: 0.03, shoulders: 0.03, biceps: 0.03, triceps: 0.026, forearms: 0.013, abs: 0.008, obliques: 0.01, quads: 0.034, hamstrings: 0.03, glutes: 0.02, calves: 0.02, traps: 0.026, lowerback: 0.012 };

/** Без одежды, чтобы видеть мышцы: спортивная форма нарисована на самом теле. */
const TRAINING = [...FACE, 'hair', 'body-torso', 'body-arms', 'body-forearms', 'body-hands', 'body-legs', 'body-feet'];

const SKIN = `
uniform vec4 bones[195]; uniform float grow[15]; uniform float size, puff;
layout(location=0) in vec3 position; layout(location=1) in vec3 growth; layout(location=2) in vec2 uv;
layout(location=3) in vec4 normal; layout(location=4) in uvec4 joints; layout(location=5) in vec4 weights; layout(location=6) in uvec2 muscle;
vec3 local() { return position * 2.04794 + growth * 2.04794 * size + normal.xyz * grow[muscle.x] * float(muscle.y) / 255. + normal.xyz * puff; }
void skin(vec3 p, vec3 n, out vec3 P, out vec3 N) {
  P = vec3(0.); N = vec3(0.);
  for (int i = 0; i < 4; i++) {
    int j = int(joints[i]) * 3; vec4 a = bones[j], b = bones[j + 1], c = bones[j + 2]; vec4 q = vec4(p, 1.);
    P += weights[i] * vec3(dot(a, q), dot(b, q), dot(c, q)); N += weights[i] * vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
  }
}`;
const VERTEX = `#version 300 es
precision highp float;${SKIN}
uniform mat4 view, sun; out vec3 P, N, rest; out vec2 UV; out vec4 S;
void main() { rest = local(); skin(rest, normal.xyz, P, N); UV = uv; S = sun * vec4(P + normalize(N) * .006, 1.); gl_Position = view * vec4(P, 1.); }`;
const DEPTH = `#version 300 es
precision highp float;${SKIN}
uniform mat4 sun; void main() { vec3 P, N; skin(local(), normal.xyz, P, N); gl_Position = sun * vec4(P, 1.); }`;
const SHADOW = `uniform highp sampler2DShadow shadow;
float lit(vec4 s) {
  vec3 q = s.xyz / s.w * .5 + .5; q.z -= .0022; float sum = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(shadow, vec3(q.xy + vec2(x, y) * 1.3 / 1024., q.z));
  return sum / 9.;
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec3 P, N, rest; in vec2 UV; in vec4 S; out vec4 color;
uniform sampler2D albedo, bumps, orm, mapShow; uniform highp usampler2D mapId; ${SHADOW}
uniform vec4 wear; uniform vec2 yaw; uniform vec3 eye, accent, tint, zone[15]; uniform float dye, bump, gloss, fade, xray, time; uniform int kind, picked, side; // kind: 0 ткань, 1 кожа, 2 волосы, 3 глаза, 4 палитра
const vec3 PALETTE[8] = vec3[8](vec3(.2, .1, .045), vec3(.62, .64, .68), vec3(.13, .14, .17), vec3(.14, .06, .03), vec3(.75, .48, .14), vec3(.2, .5, 1.), vec3(.8, .75, .62), vec3(.6, .08, .06));
vec3 lamp(float x, float y, float z) { return normalize(vec3(x * yaw.x - z * yaw.y, y, x * yaw.y + z * yaw.x)); }
float hash(vec3 p) { p = fract(floor(p * 90.) * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 light(vec3 n, vec3 e, vec3 l, vec3 power, vec3 base, float rough, float metal, float wrap) {
  vec3 h = normalize(e + l); float nl = dot(n, l), nh = max(dot(n, h), 0.), a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.) + 1.;
  vec3 f0 = mix(vec3(.04), base, metal), f = f0 + (1. - f0) * pow(1. - max(dot(e, h), 0.), 5.);
  float k = max((nl + wrap) / (1. + wrap), 0.), v = .25 / max(mix(max(nl, 0.), 1., a) * mix(max(dot(n, e), 0.), 1., a), .04);
  vec3 soft = wrap > 0. ? mix(vec3(k), pow(vec3(k), vec3(.72, 1.05, 1.2)), .8) : vec3(k); // край тени на коже теплее
  return power * (base * (1. - metal) * soft + f * a2 / (3.14159 * d * d) * v * max(nl, 0.) * 3.14159);
}
void main() {
  if (side != 0) { float h = hash(rest) * .92 + .04; if (side > 0 ? h < fade : h > fade) discard; } // одежда рассыпается, под ней появляется тело
  vec3 e = normalize(eye - P), n = normalize(N); if (!gl_FrontFacing && kind != 4) n = -n;
  vec3 base; float rough = gloss, metal = 0., ao = 1., glow = 0.;
  if (kind == 4) {
    int i = int(clamp(UV.x, 0., .999) * 8.); base = PALETTE[i]; metal = i == 1 || i == 2 || i == 4 ? .9 : 0.; rough = i == 1 ? .28 : i == 2 ? .45 : i == 4 ? .32 : .75; glow = i == 5 ? 1. : 0.;
    if (i == 0) base *= .75 + .5 * hash(vec3(rest.xy * 3., rest.z * .3));
    if (i == 5) base = accent * accent;
  } else {
    base = pow(texture(albedo, UV).rgb, vec3(2.2));
    if (bump > 0.) { // нормали из текстуры без хранения касательных
      vec3 dp1 = dFdx(P), dp2 = dFdy(P); vec2 du1 = dFdx(UV), du2 = dFdy(UV); vec3 c2 = cross(dp2, n), c1 = cross(n, dp1), t = c2 * du1.x + c1 * du2.x, b = c2 * du1.y + c1 * du2.y;
      float m = max(dot(t, t), dot(b, b)); vec3 q = texture(bumps, UV).xyz * 2. - 1.; q.xy *= bump; if (m > 0.) n = normalize(mat3(t / sqrt(m), -b / sqrt(m), n) * q);
    }
    if (kind == 0) {
      vec3 o = texture(orm, UV).rgb; ao = o.r; rough = clamp(o.g, .2, 1.); metal = o.b;
      float green = smoothstep(1.05, 1.35, base.g / max(max(base.r, base.b), .002)); // перекрашиваем только зелёную ткань
      base = mix(base, tint * dot(base, vec3(.5, 1.6, .5)) * (dye > 1. ? 32. : 5.2), dye > 1. ? 1. : green * dye); // dye 2: тёмные штаны без зелёного красим целиком
    }
    if (kind == 2) base *= tint;
  }
  if (kind == 1) { // спортивная форма поверх рисунка на теле: шорты, у женщины ещё топ
    float x = abs(rest.x), hem = wear.x + .02 * smoothstep(.0, .2, x), cloth = smoothstep(hem, hem + .003, rest.y) * smoothstep(wear.y, wear.y - .003, rest.y) * step(x, .3);
    float top = smoothstep(wear.z, wear.z + .003, rest.y) * smoothstep(wear.w, wear.w - .003, rest.y) * step(x, .17); cloth = max(cloth, top) * smoothstep(0., .2, xray);
    float trim = cloth * (1. - smoothstep(.0, .012, min(abs(rest.y - hem - .008), abs(rest.y - wear.y + .008)))) * step(top, .5);
    base = mix(base, mix(vec3(.022, .026, .036), accent * accent * .6, trim), cloth); rough = mix(rough, .8, cloth);
  }
  if (kind == 1 && xray > 0.) {
    int id = int(texture(mapId, UV).r); float show = texture(mapShow, UV).r, on = id == picked ? 1. : 0., line = show * (1. - show) * 4.;
    float any = picked > 0 ? 1. : 0.; vec3 c = mix(zone[id] * zone[id], accent * accent, on * .85); base *= mix(1., mix(.5, 1., on * show), any * xray);
    float tone = clamp(dot(base, vec3(.3, .5, .2)) * 1.5 + .08, .15, .85); // цвет ранга сохраняет рисунок тела
    base = mix(base, c * tone, show * xray * mix(.72, mix(.16, .95, on), any));
    glow = xray * show * on * (.22 + .1 * sin(time * 3.)); base = mix(base, base * .35, line * xray * .55 * mix(1., mix(.4, 1., on), any));
  }
  float shade = lit(S), wrap = kind == 1 ? .28 : 0.; vec3 K = lamp(-.55, .8, .75);
  vec3 c = light(n, e, K, vec3(3.3, 3.1, 2.85) * (kind == 1 ? .72 : 1.) * mix(shade, 1., kind == 1 ? .06 : 0.), base, rough, metal, wrap);
  c += light(n, e, lamp(.9, .25, .55), vec3(.62, .72, .95), base, rough, metal, wrap);
  c += light(n, e, lamp(.35, .5, -1.), (accent * accent * 3.2 + .5) * (kind == 1 ? .45 : 1.), base, rough, metal, 0.);
  vec3 sky = mix(vec3(.13, .11, .12), vec3(.34, .38, .48), n.y * .5 + .5); c += base * sky * ao * mix(1., .5, metal) + mix(vec3(.04), base, metal) * sky * (1. - rough) * 1.2;
  c += accent * accent * pow(1. - max(dot(n, e), 0.), 4.) * .35 * ao; c += base * glow * (kind == 4 ? 3.5 : 1.6);
  c *= smoothstep(-.25, .5, P.y) * .35 + .65; c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  color = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}`;
const FLOOR_VERTEX = `#version 300 es
uniform mat4 view, sun; out vec2 at; out vec4 S; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; at = q; vec4 p = vec4(q.x * .95, 0., q.y * .95, 1.); S = sun * p; gl_Position = view * p; }`;
const FLOOR = `#version 300 es
precision highp float; in vec2 at; in vec4 S; out vec4 color; uniform vec3 accent; uniform float alpha; ${SHADOW}
void main() {
  float r = length(at), ring = smoothstep(.012, 0., abs(r - .82)) + .45 * smoothstep(.006, 0., abs(r - .74)), disc = smoothstep(.83, .8, r);
  float a = atan(at.y, at.x), marks = smoothstep(.02, 0., abs(r - .78)) * step(.55, fract(a * 11.46)); vec3 c = accent * (.1 + .16 * r) * disc + accent * (ring + marks * .5); float dark = (1. - lit(S)) * disc * .75;
  float A = clamp(disc * .55 + ring + marks * .4 + dark * .5, 0., 1.) * alpha; color = vec4(c * (1. - dark) * alpha, A);
}`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const pose = (q, k, x, y, z, o = new Float32Array(16)) => {
  const a = q[k], b = q[k + 1], c = q[k + 2], w = q[k + 3];
  o[0] = 1 - 2 * (b * b + c * c); o[1] = 2 * (a * b + c * w); o[2] = 2 * (a * c - b * w); o[4] = 2 * (a * b - c * w); o[5] = 1 - 2 * (a * a + c * c); o[6] = 2 * (b * c + a * w);
  o[8] = 2 * (a * c + b * w); o[9] = 2 * (b * c - a * w); o[10] = 1 - 2 * (a * a + b * b); o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o;
};
const lookAt = (from, to) => {
  const f = [0, 1, 2].map((i) => from[i] - to[i]), l = Math.hypot(...f), z = f.map((x) => x / l), s = Math.hypot(z[2], z[0]), x = [z[2] / s, 0, -z[0] / s], y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]];
  const d = (v) => -(v[0] * from[0] + v[1] * from[1] + v[2] * from[2]); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
};
/** Свет стоит относительно камеры: и спереди, и со спины герой освещён одинаково. */
const sunFor = (a) => { const c = Math.cos(a), s = Math.sin(a), [x, z] = [-1.32, 1.8]; return mul(new Float32Array([1 / 1.15, 0, 0, 0, 0, 1 / 1.15, 0, 0, 0, 0, -1 / 3, 0, 0, 0, -1, 1]), lookAt([x * c - z * s, 2.85, x * s + z * c], [0, 0.93, 0])); };

/** Файл моделей: сжатый заголовок JSON и массивы подряд. */
async function unpack(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const buffer = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buffer).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), buffer, from: 4 + n };
}

/** onPick(id) — нажали на мышцу, null — мимо. Возвращает null, если телефон не умеет WebGL2. */
export function createHero(onPick, folder = 'heroes/') {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl || typeof DecompressionStream === 'undefined') return null;

  const WHOLE = { height: 0.97, zoom: 1 };
  const models = new Map(), images = new Map(), now = { angle: 0.35, xray: 0, ...WHOLE };
  let goal = {}, look = null, model = null, moves = null, programs, textures, shadow, vao = null, uploaded = null;
  let clip = { name: null, start: 0 }, last = null, once = null, speed = 0, drag = null, frame = 0, awake = 0, failed = false;
  const matrices = new Float32Array(65 * 16), bones = new Float32Array(65 * 12);

  // ---------- Загрузка ----------
  async function loadModel(kind) {
    const { head, buffer, from } = await unpack(`${folder}${kind}.bin`), T = { position: Int16Array, grow: Int16Array, uv: Uint16Array, normal: Int8Array, joints: Uint8Array, weights: Uint8Array, muscle: Uint8Array, index: Uint16Array, mapId: Uint8Array, mapShow: Uint8Array, inverse: Float32Array, rest: Float32Array };
    const parts = {}; for (const p of head.parts) (parts[p.name] ??= []).push(p);
    return { ...head, kind, ...Object.fromEntries(Object.entries(head.layout).map(([k, [at, n]]) => [k, new T[k](buffer, from + at, n)])), parts };
  }
  const getModel = (kind) => { if (!models.has(kind)) models.set(kind, loadModel(kind).catch((e) => { models.delete(kind); throw e; })); return models.get(kind); };
  const getImage = (name) => {
    if (!images.has(name)) images.set(name, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { images.delete(name); no(new Error(name)); }; i.src = `${folder}${name}.jpg`; }));
    return images.get(name);
  };
  const needed = (kind) => [`skin-${kind}-color`, `skin-${kind}-normal`, `hair-${kind}-color`, 'eyes-color', ...['ranger', 'peasant'].flatMap((o) => [`${o}-color`, `${o}-normal`, `${o}-orm`])];

  // ---------- Видеопамять ----------
  function setup() {
    const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const link = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, v)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); const at = {}; return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) }; };
    programs = { main: link(VERTEX, FRAGMENT), depth: link(DEPTH, '#version 300 es\nvoid main() {}'), floor: link(FLOOR_VERTEX, FLOOR) };
    textures = new Map(); uploaded = null;
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    shadow = { t, f }; gl.enable(gl.DEPTH_TEST);
  }
  function upload(m, pictures) {
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attribute = (i, data, n, type, normalized, integer = false) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); if (integer) gl.vertexAttribIPointer(i, n, type, 0, 0); else gl.vertexAttribPointer(i, n, type, normalized, 0, 0); };
    attribute(0, m.position, 3, gl.SHORT, true); attribute(1, m.grow, 3, gl.SHORT, true); attribute(2, m.uv, 2, gl.UNSIGNED_SHORT, true); attribute(3, m.normal, 4, gl.BYTE, true);
    attribute(4, m.joints, 4, gl.UNSIGNED_BYTE, false, true); attribute(5, m.weights, 4, gl.UNSIGNED_BYTE, true); attribute(6, m.muscle, 2, gl.UNSIGNED_BYTE, false, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW); gl.bindVertexArray(null);
    const texture = (name, fill, filter) => { if (textures.has(name)) return; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); fill(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter === gl.LINEAR ? gl.LINEAR_MIPMAP_LINEAR : filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); if (filter === gl.LINEAR) gl.generateMipmap(gl.TEXTURE_2D); textures.set(name, t); };
    pictures.forEach((image, i) => texture(needed(m.kind)[i], () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image), gl.LINEAR));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    texture(`${m.kind}-id`, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, m.mapSize, m.mapSize, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, m.mapId), gl.NEAREST);
    texture(`${m.kind}-show`, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.mapSize, m.mapSize, 0, gl.RED, gl.UNSIGNED_BYTE, m.mapShow), gl.LINEAR);
    uploaded = m;
  }

  // ---------- Движение ----------
  const clipOf = (name) => { const c = moves.head.clips[name], n = moves.head.joints * 4 + 4; return { ...c, n, data: (moves.data ??= new Int16Array(moves.buffer, moves.from)).subarray(c.at / 2, c.at / 2 + c.frames * n) }; };
  function sample(name, seconds, loop, out) {
    const c = clipOf(name), t = loop ? (seconds % c.long) / c.long : Math.min(1, seconds / c.long), f = t * (c.frames - 1), i = Math.min(c.frames - 2, Math.floor(f)), w = f - i, a = i * c.n, b = a + c.n;
    for (let k = 0; k < c.n; k += 4) { let d = 0; for (let z = 0; z < 4; z++) d += c.data[a + k + z] * c.data[b + k + z]; const s = d < 0 && k < c.n - 4 ? -1 : 1; for (let z = 0; z < 4; z++) out[k + z] = c.data[a + k + z] * (1 - w) + c.data[b + k + z] * s * w; }
    return out;
  }
  const buffers = [new Float32Array(264), new Float32Array(264)];
  function animate(time) {
    const idle = now.xray > 0.5 ? 'idle' : LOOKS[look.kind].idle;
    if (once && time - once.start > clipOf(once.name).long) once = null;
    const wanted = once?.name ?? idle;
    if (clip.name !== wanted) { last = clip.name ? { ...clip, end: time } : null; clip = { name: wanted, start: once ? once.start : time, loop: !once }; }
    const q = sample(clip.name, time - clip.start, clip.loop, buffers[0]), mix = last ? Math.min(1, (time - last.end) / 0.25) : 1;
    if (mix < 1) { const p = sample(last.name, time - last.start, last.loop, buffers[1]); for (let k = 0; k < 264; k += 4) { const s = k < 260 && q[k] * p[k] + q[k + 1] * p[k + 1] + q[k + 2] * p[k + 2] + q[k + 3] * p[k + 3] < 0 ? -1 : 1; for (let z = 0; z < 4; z++) q[k + z] = q[k + z] * mix + p[k + z] * s * (1 - mix); } } else last = null;
    for (let j = 0; j < 65; j++) {
      const k = j * 4, l = Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]); for (let z = 0; z < 4; z++) q[k + z] /= l;
      const r = j * 7 + 4, own = pose(q, k, model.rest[r] + (j === 1 ? q[260] / 16000 : 0), model.rest[r + 1] + (j === 1 ? q[261] / 16000 : 0), model.rest[r + 2] + (j === 1 ? q[262] / 16000 : 0));
      const m = model.up[j] < 0 ? own : mul(matrices.subarray(model.up[j] * 16, model.up[j] * 16 + 16), own); matrices.set(m, j * 16);
      const s = mul(m, model.inverse.subarray(j * 16, j * 16 + 16)); for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) bones[j * 12 + row * 4 + c] = s[c * 4 + row];
    }
  }

  // ---------- Кадр ----------
  const camera = () => {
    const aspect = canvas.width / canvas.height, d = 5.4, s = Math.min(d / 1.16, (d * aspect) / 1.02) * now.zoom, eye = [Math.sin(-now.angle) * d, now.height + 0.62, Math.cos(now.angle) * d];
    const near = 1, far = 12, p = new Float32Array([s / aspect, 0, 0, 0, 0, s, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    return { eye, view: mul(p, lookAt(eye, [0, now.height, 0])) };
  };
  function draw(time) {
    const ratio = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h || !uploaded || uploaded !== model || gl.isContextLost()) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    animate(time);
    const outfit = LOOKS[look.kind], dye = look.color ?? outfit.tint, dressed = outfit[model.kind], { eye, view } = camera(), accent = rgb(look.accent), xray = now.xray, sun = sunFor(now.angle);
    const names = [...new Set([...(xray < 0.999 ? dressed : []), ...(xray > 0.001 ? TRAINING : [])])], sides = (n) => (dressed.includes(n) ? (TRAINING.includes(n) ? 0 : 1) : -1);
    const levels = new Float32Array(15); let size = 0; MAP_MUSCLES.forEach((id, i) => { levels[i + 1] = look.muscles[id].growth * RISE[id] * (model.kind === 'female' ? 0.75 : 1); size += look.muscles[id].growth / 14; });
    const shape = (p) => { gl.useProgram(p.p); gl.uniform4fv(p.at('bones'), bones); gl.uniform1fv(p.at('grow'), levels); gl.uniform1f(p.at('size'), size); gl.uniformMatrix4fv(p.at('sun'), false, sun); };
    const parts = names.flatMap((n) => (model.parts[n] ?? []).map((p) => ({ ...p, side: sides(n) })));
    gl.bindVertexArray(vao);

    shape(programs.depth); gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    for (const p of parts) if (p.side >= 0 ? xray < 0.5 || !p.side : xray >= 0.5) gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, p.first * 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const main = programs.main, set = (n, v) => gl.uniform1f(main.at(n), v), bind = (unit, name, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(main.at(name), unit); };
    shape(main); gl.uniformMatrix4fv(main.at('view'), false, view); gl.uniform3fv(main.at('eye'), eye); gl.uniform2f(main.at('yaw'), Math.cos(now.angle), Math.sin(now.angle)); gl.uniform3fv(main.at('accent'), accent);
    gl.uniform3fv(main.at('zone'), [[0, 0, 0], ...MAP_MUSCLES.map((id) => { const m = look.muscles[id], c = rgb(m.color ?? '#8d97a8').map((x) => x * (0.3 + 0.7 * (m.charge ?? 1))); return m.fading ? c.map((x, i) => x * 0.35 + [0.35, 0.1, 0.1][i]) : c; })].flat());
    gl.uniform1i(main.at('picked'), look.selected ? MAP_MUSCLES.indexOf(look.selected) + 1 : 0); set('fade', xray); set('xray', xray); set('time', time);
    gl.uniform4fv(main.at('wear'), model.kind === 'female' ? [0.8, 1.075, 1.2, 1.375] : [0.72, 1.1, 9, 9]);
    bind(4, 'shadow', shadow.t); bind(5, 'mapId', textures.get(`${model.kind}-id`)); bind(3, 'mapShow', textures.get(`${model.kind}-show`));
    for (const p of parts) {
      const cloth = p.texture === 'ranger' || p.texture === 'peasant', skin = p.texture.startsWith('skin'), hair = p.texture.startsWith('hair'), palette = p.texture === 'palette';
      gl.uniform1i(main.at('kind'), cloth ? 0 : skin ? 1 : hair ? 2 : palette ? 4 : 3); gl.uniform1i(main.at('side'), p.side); set('puff', p.name === 'ranger-hood' ? 0.013 : 0); // под капюшоном помещаются волосы
      if (!palette) bind(0, 'albedo', textures.get(`${p.texture}-color`)); if (cloth || skin) bind(1, 'bumps', textures.get(`${p.texture}-normal`)); if (cloth) bind(2, 'orm', textures.get(`${p.texture}-orm`));
      const tint = hair ? (p.name === 'fur' ? [2.6, 2.3, 2.1] : [2.1, 1.7, 1.45]) : rgb(dye ?? '#000000').map((x) => (look.color ? x * 0.65 : x) ** 2); gl.uniform3fv(main.at('tint'), tint);
      set('dye', look.color && p.name === 'peasant-legs' ? 2 : dye ? 1 : 0); set('bump', skin ? 1.25 : cloth && p.name !== 'robe' ? 1 : 0); set('gloss', skin ? 0.5 : hair ? 0.55 : 0.12);
      gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, p.first * 2);
    }
    const floor = programs.floor; gl.useProgram(floor.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniformMatrix4fv(floor.at('view'), false, view); gl.uniformMatrix4fv(floor.at('sun'), false, sun); gl.uniform3fv(floor.at('accent'), accent); gl.uniform1f(floor.at('alpha'), 1); gl.uniform1i(floor.at('shadow'), 4);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true); gl.bindVertexArray(null);
  }

  let drawn = 0;
  /** Тридцать кадров в секунду, и только 20 секунд после последнего касания: в зале важна батарея. */
  function step(ms) {
    frame = 0;
    if (!model || !canvas.isConnected || document.hidden) return;
    const busy = Object.keys(goal).length > 0 || drag || speed;
    if (busy || ms - drawn > 32) {
      const pace = Math.min(3, Math.max(1, (ms - drawn) / 16.7)), still = matchMedia('(prefers-reduced-motion: reduce)').matches; drawn = ms;
      for (const key of Object.keys(goal)) { const rate = key === 'xray' ? 0.09 : 0.14; now[key] += (goal[key] - now[key]) * (1 - (1 - rate) ** pace); if (still || Math.abs(goal[key] - now[key]) < 0.004) { now[key] = goal[key]; delete goal[key]; } }
      if (!drag && goal.angle === undefined) { now.angle += speed; speed = still || Math.abs(speed) < 0.0008 ? 0 : speed * 0.93 ** pace; }
      draw(ms / 1000);
    }
    if (busy || once || last || ms < awake) frame = requestAnimationFrame(step);
  }
  function wake() { awake = performance.now() + 20000; frame ||= requestAnimationFrame(step); }

  // ---------- Управление ----------
  function turnTo(to) { const full = Math.PI * 2; goal.angle = now.angle + ((((to - now.angle) % full) + full * 1.5) % full) - Math.PI; speed = 0; }
  /** Точки тела на экране: для выбора пальцем и наезда камеры. */
  function bodyPoints(visit) {
    for (const [name, list] of Object.entries(model.parts)) if (name.startsWith('body-')) for (const p of list) for (let i = p.first; i < p.first + p.count; i += 3) {
      const v = model.index[i]; if (!model.muscle[v * 2]) continue;
      const at = [0, 0, 0], n = [0, 0, 0], x = model.position[v * 3] / 16000, y = model.position[v * 3 + 1] / 16000, z = model.position[v * 3 + 2] / 16000, a = model.normal[v * 4], b = model.normal[v * 4 + 1], c = model.normal[v * 4 + 2];
      for (let k = 0; k < 4; k++) { const w = model.weights[v * 4 + k] / 255; if (!w) continue; const o = model.joints[v * 4 + k] * 12; for (let r = 0; r < 3; r++) { at[r] += w * (bones[o + r * 4] * x + bones[o + r * 4 + 1] * y + bones[o + r * 4 + 2] * z + bones[o + r * 4 + 3]); n[r] += w * (bones[o + r * 4] * a + bones[o + r * 4 + 1] * b + bones[o + r * 4 + 2] * c); } }
      visit(model.muscle[v * 2], at, n);
    }
  }
  function pick(x, y) {
    const box = canvas.getBoundingClientRect(), { eye, view } = camera(), near = [];
    bodyPoints((id, p, n) => {
      if (n[0] * (eye[0] - p[0]) + n[1] * (eye[1] - p[1]) + n[2] * (eye[2] - p[2]) < 0) return;
      const w = view[3] * p[0] + view[7] * p[1] + view[11] * p[2] + view[15], sx = (view[0] * p[0] + view[4] * p[1] + view[8] * p[2] + view[12]) / w, sy = (view[1] * p[0] + view[5] * p[1] + view[9] * p[2] + view[13]) / w;
      const far = Math.hypot((sx + 1) / 2 * box.width - x, (1 - sy) / 2 * box.height - y); if (far < 22) near.push([far, w, id]);
    });
    const front = Math.min(...near.map((q) => q[1])), hit = near.filter((q) => q[1] < front + 0.12).sort((a, b) => a[0] - b[0])[0];
    return hit ? MAP_MUSCLES[hit[2] - 1] : null;
  }
  function focus(id) {
    if (!id) { Object.assign(goal, WHOLE, { xray: 0 }); return wake(); }
    let y = 0, side = 0, n = 0; const number = MAP_MUSCLES.indexOf(id) + 1; bodyPoints((m, p, d) => { if (m === number) { y += p[1]; side += d[2]; n++; } });
    Object.assign(goal, { height: y / n, zoom: 2.1, xray: 1 }); turnTo(side > 0 ? 0.35 : Math.PI + 0.35); wake();
  }

  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, moved: 0 }; speed = 0; delete goal.angle; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); speed = dx * 0.011; now.angle += speed; wake(); });
  canvas.addEventListener('pointerup', (e) => {
    const tap = drag && drag.moved < 6; drag = null; wake(); if (!tap || !model) return; speed = 0;
    const box = canvas.getBoundingClientRect(); onPick(pick(e.clientX - box.left, e.clientY - box.top));
  });
  canvas.addEventListener('pointercancel', () => { drag = null; speed = 0; });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); uploaded = null; });
  canvas.addEventListener('webglcontextrestored', () => { setup(); if (look) show(look); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  new ResizeObserver(wake).observe(canvas);
  setup();

  /** look: { gender, kind, color, accent, selected, muscles: { id: { color, fading, growth, charge } } }. Усталая мышца тускнее. */
  async function show(next) {
    const before = look; look = next;
    try {
      const [m, pictures, clips] = await Promise.all([getModel(next.gender), Promise.all(needed(next.gender).map(getImage)), moves ?? unpack(`${folder}moves.bin`)]);
      if (look !== next && look.gender !== next.gender) return; // пока грузили, выбрали другого
      moves = clips; model = m; if (uploaded !== m) upload(m, pictures);
      if (!canvas.classList.contains('ready')) { animate(performance.now() / 1000); canvas.classList.add('ready'); if (look.selected) focus(look.selected); }
      else if (before?.selected !== next.selected) focus(next.selected);
      failed = false; draw(performance.now() / 1000); wake();
    } catch (e) { failed = true; canvas.dispatchEvent(new CustomEvent('herofailed', { detail: e })); }
  }
  return {
    canvas, show,
    get failed() { return failed; },
    /** Показывает другую сторону: спереди или сзади. */
    flip() { turnTo(Math.cos(now.angle) > 0 ? Math.PI + 0.35 : 0.35); wake(); },
    front() { turnTo(0.35); wake(); },
    /** Одно движение: 'attack' берётся по классу, остальные — по имени. */
    play(name) { if (!model) return; once = { name: name === 'attack' ? LOOKS[look.kind].attack : name, start: performance.now() / 1000 }; wake(); },
    /** Кадр для проверок: угол, одежда (0) или мышцы (1), время движения. */
    still(angle, xray = 0, time = 1, zoom = WHOLE) { goal = {}; speed = 0; Object.assign(now, { angle, xray }, zoom); clip = { name: null, start: 0 }; last = null; cancelAnimationFrame(frame); frame = 0; animate(0); draw(time); },
  };
}
