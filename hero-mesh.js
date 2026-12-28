// Лепит объёмное тело героя из простых форм. Чем больше growth мышцы (0…1), тем она толще.
// Метры: y вверх, z вперёд, к зрителю. Описана половина тела (x ≥ 0), вторая — зеркало.

const V = (x, y, z) => [x, y, z];
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => V(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const unit = (a) => { const l = Math.hypot(...a); return V(a[0] / l, a[1] / l, a[2] / l); };

// ---------- Скелет: форма тела под мышцами ----------
const ball = (c, r, k = 0.03) => ({ c, r, k });
const limb = (a, b, ra, rb, k = 0.03) => ({ a, b, ra, rb, k });
const BODY = [
  // голова: череп, лицо, подбородок, нос, уши; шея
  ball(V(0, 1.738, -0.006), V(0.073, 0.083, 0.09)), ball(V(0, 1.678, 0.03), V(0.055, 0.06, 0.06)), ball(V(0, 1.633, 0.062), V(0.03, 0.02, 0.022), 0.03),
  limb(V(0, 1.716, 0.086), V(0, 1.688, 0.097), 0.007, 0.011, 0.014), ball(V(0.073, 1.7, -0.004), V(0.008, 0.024, 0.015), 0.012),
  limb(V(0, 1.46, -0.022), V(0, 1.65, -0.012), 0.058, 0.05),
  limb(V(0.03, 1.565, -0.03), V(0.165, 1.492, -0.018), 0.03, 0.03, 0.04),
  // грудная клетка с боками, живот, таз
  ball(V(0, 1.335, -0.008), V(0.155, 0.2, 0.1)), limb(V(0.128, 1.4, -0.03), V(0.085, 1.12, -0.015), 0.055, 0.05, 0.04),
  ball(V(0, 1.11, 0.002), V(0.12, 0.2, 0.084)), ball(V(0, 0.95, -0.002), V(0.15, 0.1, 0.086)),
  limb(V(0.02, 1.487, 0.044), V(0.17, 1.502, -0.002), 0.013, 0.016, 0.02),
  // рука и кулак
  limb(V(0.19, 1.45, -0.01), V(0.285, 1.185, -0.012), 0.043, 0.035), limb(V(0.285, 1.185, -0.012), V(0.362, 0.945, 0.045), 0.035, 0.024),
  ball(V(0.38, 0.878, 0.062), V(0.029, 0.045, 0.043), 0.022), ball(V(0.392, 0.868, 0.082), V(0.022, 0.034, 0.024), 0.012), limb(V(0.362, 0.905, 0.09), V(0.372, 0.866, 0.108), 0.013, 0.012, 0.01),
  // нога и ступня
  limb(V(0.09, 0.9, -0.004), V(0.112, 0.5, 0.004), 0.08, 0.046), limb(V(0.112, 0.5, 0.002), V(0.122, 0.09, -0.02), 0.043, 0.029),
  ball(V(0.113, 0.502, 0.034), V(0.032, 0.04, 0.028), 0.02),
  ball(V(0.123, 0.042, -0.045), V(0.036, 0.042, 0.045)), ball(V(0.137, 0.026, 0.045), V(0.043, 0.032, 0.105), 0.035),
];
const VISOR = ball(V(0, 1.722, 0.032), V(0.0695, 0.0125, 0.069));

// ---------- Мышцы: от точки a до точки b, ширина w, толщина d, n — куда смотрит ----------
const m = (id, a, b, w, d, n) => ({ id, a, b, w, d, n });
const MUSCLE_FORMS = [
  m('chest', V(-0.012, 1.36, 0.076), V(0.2, 1.405, 0.034), 0.074, 0.028, V(0.32, -0.02, 1)),
  m('chest', V(-0.006, 1.318, 0.082), V(0.168, 1.345, 0.046), 0.036, 0.022, V(0.3, -0.1, 1)),
  m('chest', V(0.0, 1.44, 0.062), V(0.19, 1.465, 0.02), 0.042, 0.022, V(0.25, 0.45, 1)),
  m('shoulders', V(0.148, 1.515, 0.02), V(0.248, 1.315, 0.018), 0.04, 0.034, V(0.3, 0, 1)),
  m('shoulders', V(0.168, 1.527, -0.01), V(0.27, 1.3, -0.012), 0.044, 0.036, V(1, 0.3, 0)),
  m('shoulders', V(0.14, 1.505, -0.045), V(0.25, 1.325, -0.034), 0.04, 0.03, V(0.3, 0, -1)),
  m('biceps', V(0.205, 1.4, 0.016), V(0.294, 1.17, 0.02), 0.036, 0.034, V(0, 0, 1)),
  m('triceps', V(0.225, 1.42, -0.035), V(0.302, 1.175, -0.03), 0.032, 0.03, V(0.6, 0, -1)),
  m('triceps', V(0.195, 1.41, -0.038), V(0.276, 1.18, -0.036), 0.03, 0.032, V(-0.4, 0, -1)),
  m('forearms', V(0.286, 1.24, 0.002), V(0.364, 0.96, 0.045), 0.029, 0.026, V(1, 0, 0.6)),
  m('forearms', V(0.268, 1.2, 0.01), V(0.35, 0.965, 0.05), 0.027, 0.024, V(-0.7, 0, 0.7)),
  m('forearms', V(0.29, 1.21, -0.022), V(0.366, 0.965, 0.028), 0.027, 0.023, V(0.2, 0, -1)),
  ...[1.243, 1.176, 1.108].map((y, i) => m('abs', V(-0.006, y, 0.082 - i * 0.001), V(0.077, y + 0.005, 0.066 - i * 0.001), 0.038, 0.02, V(0.2, 0, 1))),
  m('abs', V(0.036, 1.085, 0.071), V(0.022, 0.925, 0.074), 0.037, 0.02, V(0.15, 0, 1)),
  m('obliques', V(0.105, 1.22, 0.022), V(0.112, 0.96, 0.03), 0.055, 0.024, V(1, 0, 0.6)),
  m('obliques', V(0.105, 1.315, 0.06), V(0.15, 1.225, 0.008), 0.02, 0.014, V(1, 0, 0.8)),
  m('obliques', V(0.096, 1.275, 0.062), V(0.142, 1.185, 0.01), 0.02, 0.014, V(1, 0, 0.8)),
  m('traps', V(0.004, 1.63, -0.04), V(0.195, 1.49, -0.022), 0.044, 0.026, V(0.35, 0.9, -0.4)),
  m('traps', V(0.034, 1.6, -0.058), V(0.014, 1.13, -0.094), 0.064, 0.024, V(0.15, 0, -1)),
  m('traps', V(-0.01, 1.462, -0.088), V(0.19, 1.482, -0.05), 0.046, 0.022, V(0.2, 0.15, -1)),
  m('back', V(0.168, 1.42, -0.044), V(0.046, 1.03, -0.066), 0.088, 0.028, V(0.8, 0, -1)),
  m('back', V(0.03, 1.36, -0.088), V(0.205, 1.4, -0.04), 0.075, 0.021, V(0.35, 0, -1)),
  m('back', V(0.05, 1.2, -0.078), V(0.175, 1.36, -0.05), 0.07, 0.022, V(0.5, 0, -1)),
  m('lowerback', V(0.032, 1.23, -0.076), V(0.036, 0.965, -0.08), 0.036, 0.024, V(0.1, 0, -1)),
  m('glutes', V(0.036, 1.015, -0.05), V(0.108, 0.835, -0.046), 0.084, 0.052, V(0.25, 0, -1)),
  m('glutes', V(0.112, 1.04, -0.015), V(0.152, 0.89, -0.02), 0.05, 0.026, V(1, 0, -0.5)),
  m('quads', V(0.09, 0.95, 0.036), V(0.114, 0.535, 0.044), 0.048, 0.038, V(0.1, 0, 1)),
  m('quads', V(0.14, 0.94, 0.006), V(0.146, 0.53, 0.02), 0.052, 0.032, V(1, 0, 0.45)),
  m('quads', V(0.068, 0.79, 0.026), V(0.082, 0.505, 0.036), 0.04, 0.034, V(-0.5, 0, 1)),
  m('hamstrings', V(0.118, 0.87, -0.04), V(0.142, 0.485, -0.024), 0.042, 0.034, V(0.45, 0, -1)),
  m('hamstrings', V(0.07, 0.87, -0.04), V(0.083, 0.48, -0.026), 0.042, 0.034, V(-0.35, 0, -1)),
  m('calves', V(0.142, 0.5, -0.022), V(0.136, 0.215, -0.03), 0.036, 0.033, V(0.6, 0, -1)),
  m('calves', V(0.096, 0.5, -0.022), V(0.108, 0.195, -0.032), 0.037, 0.035, V(-0.45, 0, -1)),
  m('calves', V(0.13, 0.47, 0.01), V(0.128, 0.14, 0), 0.027, 0.02, V(0.6, 0, 1)),
];
/** Номер мышцы в сетке: 0 — тело, 1…14 — мышцы, 15 — светящийся визор. */
export const MESH_MUSCLES = [...new Set(MUSCLE_FORMS.map((f) => f.id))];
export const VISOR_ID = 15;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const blend = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** Готовит формы к расчёту расстояний: у каждой есть центр, три оси и радиусы. */
function prepare(growth) {
  const oval = (c, u, v, w, r, k, id) => {
    const row = (axis, radius) => [axis[0] / radius, axis[1] / radius, axis[2] / radius];
    return { c, id, k, u: row(u, r[0]), v: row(v, r[1]), w: row(w, r[2]), rx: 1 / r[0], ry: 1 / r[1], rz: 1 / r[2], small: Math.min(...r), width: r[0] };
  };
  const round = (f, id) => oval(f.c, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), f.r, f.k, id);
  const body = BODY.map((f) => {
    if (f.c) return round(f);
    const ba = sub(f.b, f.a);
    return { limb: true, c: f.a, ba, inv: 1 / dot(ba, ba), ra: f.ra, dr: f.rb - f.ra, k: f.k };
  });
  const muscles = MUSCLE_FORMS.map((f) => {
    const g = 0.24 + 0.76 * (growth[f.id] ?? 0) * (f.id === 'glutes' ? 0.7 : 1); // и у новичка мышцы видны
    const axis = sub(f.b, f.a), v = unit(axis);
    const w = unit(sub(f.n, v.map((x) => x * dot(f.n, v)))), u = cross(v, w);
    const c = f.a.map((x, i) => (x + f.b[i]) / 2 + w[i] * f.d * (0.5 * g - 0.12)); // рост в основном наружу
    return oval(c, u, v, w, V(f.w * (0.97 + 0.16 * g), Math.sqrt(dot(axis, axis)) / 2, f.d * (0.85 + 0.55 * g)), 0, MESH_MUSCLES.indexOf(f.id) + 1);
  });
  return { body, muscles: [...muscles, round(VISOR, VISOR_ID)] };
}

function distance(f, x, y, z) {
  const px = x - f.c[0], py = y - f.c[1], pz = z - f.c[2];
  if (f.limb) { // конечность: цилиндр, который сужается
    const b = f.ba, t = Math.min(1, Math.max(0, (px * b[0] + py * b[1] + pz * b[2]) * f.inv));
    const dx = px - b[0] * t, dy = py - b[1] * t, dz = pz - b[2] * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - f.ra - f.dr * t;
  }
  const { u, v, w } = f;
  const a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], c = px * w[0] + py * w[1] + pz * w[2];
  const k0 = Math.sqrt(a * a + b * b + c * c);
  if (k0 < 1e-6) return -f.small;
  const i = a * f.rx, j = b * f.ry, k = c * f.rz;
  return (k0 * (k0 - 1)) / Math.sqrt(i * i + j * j + k * k);
}

/** Расстояние до поверхности. В out: ближайшая мышца, расстояние до неё и до соседней, место поперёк волокон. */
function field(body, muscles, x, y, z, out) {
  let base = 1, first = 1, second = 1, other = 1, muscle = 1, near = null; // other — ближайшая чужая мышца
  for (let i = 0; i < body.length; i++) base = blend(base, distance(body[i], x, y, z), body[i].k);
  for (let i = 0; i < muscles.length; i++) {
    const f = muscles[i], d = distance(f, x, y, z);
    muscle = blend(muscle, d, 0.012);
    if (d < first) {
      if (near && near.id !== f.id) other = first;
      second = first; first = d; near = f;
    } else {
      if (d < second) second = d;
      if (d < other && f.id !== near.id) other = d;
    }
  }
  if (out) {
    out.near = near; out.first = first; out.gap = second - first; out.border = other - first;
    out.across = near ? ((x - near.c[0]) * near.u[0] + (y - near.c[1]) * near.u[1] + (z - near.c[2]) * near.u[2]) * near.width : 0;
  }
  return blend(base, muscle, 0.02);
}

const closeTo = (forms, x, y, z, reach) => forms.filter((f) => distance(f, x, y, z) < reach);

/** Сетка половины тела. cell — размер ячейки в метрах: меньше — глаже, но дольше. */
export function buildHero(growth, cell = 0.0075) {
  const forms = prepare(growth);
  const NX = Math.ceil(0.47 / cell) + 2, NY = Math.ceil(1.86 / cell) + 3, NZ = Math.ceil(0.4 / cell) + 2;
  const X = (i) => (i - 0.5) * cell, Y = (j) => (j - 2) * cell - 0.005, Z = (k) => k * cell - 0.2; // первый столбец ячеек ровно посередине
  const at = (i, j, k) => i + NX * (j + NY * k);
  const values = new Float32Array(NX * NY * NZ).fill(1);

  // Считаем только рядом с поверхностью: кубами по 8 точек, в каждом учитываем лишь близкие формы.
  const B = 6, reach = cell * B * 0.87 + 0.045;
  for (let k0 = 0; k0 < NZ; k0 += B) for (let j0 = 0; j0 < NY; j0 += B) for (let i0 = 0; i0 < NX; i0 += B) {
    const cx = Math.abs(X(i0 + B / 2)), cy = Y(j0 + B / 2), cz = Z(k0 + B / 2);
    const body = closeTo(forms.body, cx, cy, cz, reach), muscles = closeTo(forms.muscles, cx, cy, cz, reach);
    if (!body.length && !muscles.length) continue;
    for (let k = k0; k < Math.min(k0 + B, NZ); k++) for (let j = j0; j < Math.min(j0 + B, NY); j++) for (let i = i0; i < Math.min(i0 + B, NX); i++)
      values[at(i, j, k)] = field(body, muscles, Math.abs(X(i)), Y(j), Z(k));
  }

  // Точка в каждой ячейке, через которую проходит поверхность.
  const index = new Int32Array(NX * NY * NZ).fill(-1), points = [];
  for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const c = at(i, j, k), inside = values[c] < 0;
    if (values[c + 1] < 0 === inside && values[c + NX] < 0 === inside && values[c + NX + 1] < 0 === inside
      && values[c + NX * NY] < 0 === inside && values[c + NX * NY + 1] < 0 === inside
      && values[c + NX * NY + NX] < 0 === inside && values[c + NX * NY + NX + 1] < 0 === inside) continue;
    let n = 0, sx = 0, sy = 0, sz = 0;
    const edge = (ax, ay, az, bx, by, bz) => {
      const a = values[at(i + ax, j + ay, k + az)], b = values[at(i + bx, j + by, k + bz)];
      if (a < 0 === b < 0) return;
      const t = a / (a - b);
      sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; n++;
    };
    for (let q = 0; q < 4; q++) {
      const p = q & 1, r = q >> 1;
      edge(0, p, r, 1, p, r); edge(p, 0, r, p, 1, r); edge(p, r, 0, p, r, 1);
    }
    index[at(i, j, k)] = points.length / 3;
    points.push(i ? X(i + sx / n) : 0, Y(j + sy / n), Z(k + sz / n));
  }
  const faces = [];
  const quad = (a, b, c, d, flip) => { if (flip) faces.push(a, c, b, a, d, c); else faces.push(a, b, c, a, c, d); };
  for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const inside = values[at(i, j, k)] < 0, id = (a, b, c) => index[at(i - a, j - b, k - c)];
    if (inside !== values[at(i + 1, j, k)] < 0) quad(id(0, 1, 1), id(0, 0, 1), id(0, 0, 0), id(0, 1, 0), !inside);
    if (i && inside !== values[at(i, j + 1, k)] < 0) quad(id(1, 0, 1), id(1, 0, 0), id(0, 0, 0), id(0, 0, 1), !inside);
    if (i && inside !== values[at(i, j, k + 1)] < 0) quad(id(1, 1, 0), id(0, 1, 0), id(0, 0, 0), id(1, 0, 0), !inside);
  }

  const count = points.length / 3, positions = new Float32Array(points), normals = new Float32Array(points.length);
  const muscle = new Uint8Array(count), cover = new Float32Array(count), shade = new Float32Array(count), fiber = new Float32Array(count);
  const out = {}, e = 0.003;
  for (let v = 0; v < count; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    const body = closeTo(forms.body, x, y, z, 0.08), muscles = closeTo(forms.muscles, x, y, z, 0.08);
    const d = (dx, dy, dz) => field(body, muscles, Math.abs(x + dx), y + dy, z + dz);
    const n = unit(V(d(e, 0, 0) - d(-e, 0, 0), d(0, e, 0) - d(0, -e, 0), d(0, 0, e) - d(0, 0, -e)));
    normals.set(n, v * 3);
    field(body, muscles, x, y, z, out);
    muscle[v] = out.near?.id ?? 0;
    cover[v] = (1 - smooth(0.003, 0.0085, out.first)) * smooth(0, 0.005, out.border); // на границе мышц тёмная линия
    fiber[v] = out.across;
    // Затенение складок: насколько тесно вокруг точки, плюс бороздка между соседними мышцами.
    const open = (h) => Math.min(1, Math.max(0, d(n[0] * h, n[1] * h, n[2] * h) / h));
    shade[v] = (0.3 + 0.7 * open(0.014)) * (0.4 + 0.6 * open(0.05)) * (1 - 0.55 * (1 - smooth(0, 0.008, out.gap)));
  }
  return { positions, normals, muscle, cover, shade, fiber, indices: new Uint32Array(faces) };
}
