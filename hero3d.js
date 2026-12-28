// Рисует героя через WebGL: поворот пальцем, нажатие на мышцу, наезд камеры, цвета по рангам.
import { MESH_MUSCLES, VISOR_ID, buildHero } from './hero-mesh.js';

const VERTEX = `
attribute vec3 position, normal, color; attribute vec3 light;
uniform vec2 turn, scale; uniform float mirror, far, height;
varying vec3 n, c, l, eye;
vec3 spin(vec3 p) { return vec3(p.x * turn.x + p.z * turn.y, p.y, p.z * turn.x - p.x * turn.y); }
void main() {
  vec3 p = spin(position * vec3(mirror, 1., 1.)) - vec3(0., height, 0.);
  n = spin(normal * vec3(mirror, 1., 1.)); c = color; l = light; eye = normalize(vec3(0., .12, far) - p);
  float z = far - p.z;
  gl_Position = vec4(p.xy * scale, (z - far) * .5, z);
}`;
const FRAGMENT = `
precision highp float;
uniform vec3 accent;
varying vec3 n, c, l, eye;
void main() {
  vec3 N = normalize(n), E = normalize(eye), K = normalize(vec3(-.55, .75, .7));
  float key = max(dot(N, K), 0.), fill = max(dot(N, normalize(vec3(.8, .1, .5))), 0.);
  float rim = pow(1. - max(dot(N, E), 0.), 3.), shine = pow(max(dot(N, normalize(K + E)), 0.), 38.);
  float line = .5 + .5 * sin(l.z * 1500.);
  vec3 base = c * c * (1. - .2 * line * step(.001, abs(l.z)));
  vec3 lit = base * (key * 1.25 * mix(.45, 1., l.x) + fill * .28 * l.x + (.2 + .14 * N.y) * l.x);
  lit += shine * .16 * l.x + accent * accent * rim * .55 * l.x * (.35 + .65 * max(N.y * .5 + .5, 0.)) + base * l.y;
  gl_FragColor = vec4(sqrt(lit / (1. + lit * .28)), 1.);
}`;
const FAR = 5.2;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const BODY = rgb('#2b313d'), IDLE = rgb('#6d7686');

/** onPick(id) — нажали на мышцу, null — мимо. Возвращает null, если телефон не умеет WebGL. */
export function createHero(onPick) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl || !gl.getExtension('OES_element_index_uint')) return null;

  const WHOLE = { height: 0.93, zoom: 1 };
  let program, buffers, mesh, built = null, look = null, speed = 0, frame = 0, drag = null;
  const now = { angle: -0.45, ...WHOLE }; // куда камера смотрит сейчас
  let goal = {}; // и куда едет

  function setup() {
    const shader = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program); gl.useProgram(program);
    buffers = Object.fromEntries(['position', 'normal', 'color', 'light', 'faces'].map((n) => [n, gl.createBuffer()]));
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }

  function attribute(name, size, data) {
    const at = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
  }

  function uploadMesh() {
    attribute('position', 3, mesh.positions);
    attribute('normal', 3, mesh.normals);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.faces);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  }

  function uploadColors() {
    const n = mesh.muscle.length, color = new Float32Array(n * 3), light = new Float32Array(n * 3);
    const accent = rgb(look.accent);
    const paint = MESH_MUSCLES.map((id) => {
      const { color: hex, fading } = look.muscles[id];
      const base = hex ? mix(rgb(hex), rgb('#3a2329'), fading ? 0.6 : 0) : IDLE, on = id === look.selected;
      return { base: look.selected && !on ? mix(base, BODY, 0.72) : base, on }; // выбрана одна — остальные приглушены
    });
    for (let v = 0; v < n; v++) {
      const id = mesh.muscle[v], w = mesh.cover[v];
      const p = id === VISOR_ID ? { base: accent, glow: 1.6 } : paint[id - 1];
      color.set(mix(BODY, p?.base ?? BODY, p ? w : 0), v * 3);
      light[v * 3] = mesh.shade[v];
      light[v * 3 + 1] = (p?.glow ?? (p?.on ? 0.2 : 0)) * w;
      light[v * 3 + 2] = p?.base && !p.glow && w > 0.4 ? mesh.fiber[v] : 0;
    }
    attribute('color', 3, color);
    attribute('light', 3, light);
  }

  function scale() {
    const aspect = canvas.width / canvas.height;
    const s = Math.min(FAR / 0.99, (FAR * aspect) / 0.5) * now.zoom; // помещаются и рост, и руки
    return [s / aspect, s];
  }

  function draw() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h || !mesh || gl.isContextLost()) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const set = (name) => gl.getUniformLocation(program, name);
    gl.uniform2f(set('turn'), Math.cos(now.angle), Math.sin(now.angle));
    gl.uniform2f(set('scale'), ...scale());
    gl.uniform1f(set('far'), FAR);
    gl.uniform1f(set('height'), now.height);
    gl.uniform3f(set('accent'), ...rgb(look.accent));
    for (const side of [1, -1]) {
      gl.uniform1f(set('mirror'), side);
      gl.frontFace(side > 0 ? gl.CCW : gl.CW);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    }
  }

  /** Рисуем только пока что-то движется: батарея в зале дороже. */
  function step() {
    frame = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const key of Object.keys(goal)) {
      now[key] += (goal[key] - now[key]) * 0.16;
      if (still || Math.abs(goal[key] - now[key]) < 0.003) { now[key] = goal[key]; delete goal[key]; }
    }
    if (!drag && goal.angle === undefined) { now.angle += speed; speed = still || Math.abs(speed) < 0.0008 ? 0 : speed * 0.93; }
    draw();
    if (Object.keys(goal).length || (speed && !drag)) play();
  }
  const play = () => { frame ||= requestAnimationFrame(step); };

  /** Мышца под пальцем: ближайшая к точке нажатия среди тех, что видны. */
  function pick(x, y) {
    const box = canvas.getBoundingClientRect(), [sx, sy] = scale(), cos = Math.cos(now.angle), sin = Math.sin(now.angle);
    const near = [];
    for (let v = 0; v < mesh.muscle.length; v++) for (const side of [1, -1]) {
      const px = mesh.positions[v * 3] * side, py = mesh.positions[v * 3 + 1] - now.height, pz = mesh.positions[v * 3 + 2];
      const z = FAR - (pz * cos - px * sin);
      const dx = ((((px * cos + pz * sin) * sx) / z + 1) / 2) * box.width - x, dy = ((1 - (py * sy) / z) / 2) * box.height - y;
      const far = Math.hypot(dx, dy);
      if (far < 16) near.push([far, z, v]);
    }
    const front = Math.min(...near.map(([, z]) => z));
    const hit = near.filter(([, z, v]) => z < front + 0.05 && mesh.cover[v] > 0.5 && mesh.muscle[v] <= MESH_MUSCLES.length).sort((a, b) => a[0] - b[0])[0];
    return hit ? MESH_MUSCLES[mesh.muscle[hit[2]] - 1] : null;
  }

  /** Поворачивает по короткому пути. */
  function turnTo(to) {
    const full = Math.PI * 2;
    goal.angle = now.angle + ((((to - now.angle) % full) + full * 1.5) % full) - Math.PI;
    speed = 0;
  }

  /** Наезжает на мышцу и поворачивает к ней героя. null — весь герой. */
  function focus(id) {
    if (!id) { Object.assign(goal, WHOLE); return play(); }
    let y = 0, front = 0, n = 0;
    const number = MESH_MUSCLES.indexOf(id) + 1;
    for (let v = 0; v < mesh.muscle.length; v++) if (mesh.muscle[v] === number && mesh.cover[v] > 0.5) {
      y += mesh.positions[v * 3 + 1]; front += mesh.normals[v * 3 + 2]; n++;
    }
    Object.assign(goal, { height: y / n, zoom: 1.75 });
    turnTo(front > 0 ? -0.35 : Math.PI - 0.35);
    play();
  }

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, moved: 0 }; speed = 0; delete goal.angle;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX; drag.moved += Math.abs(dx);
    speed = dx * 0.011; now.angle += speed;
    play();
  });
  canvas.addEventListener('pointerup', (e) => {
    const tap = drag && drag.moved < 6;
    drag = null;
    if (!tap) return play();
    speed = 0;
    const box = canvas.getBoundingClientRect(), id = pick(e.clientX - box.left, e.clientY - box.top);
    onPick(id);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; speed = 0; });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setup(); if (mesh) { uploadMesh(); uploadColors(); play(); } });
  new ResizeObserver(play).observe(canvas);
  setup();

  return {
    canvas,
    /** look: { accent, selected, muscles: { id: { color, fading, growth } } } */
    show(next) {
      const moved = look?.selected !== next.selected;
      look = next;
      const key = MESH_MUSCLES.map((id) => next.muscles[id].growth.toFixed(3)).join();
      if (key === built) {
        if (!mesh) return; // ещё лепится: возьмёт свежий look сам
        uploadColors();
        if (moved) focus(next.selected);
        return play();
      }
      built = key;
      // Лепка занимает доли секунды: сначала показываем экран, потом героя.
      setTimeout(() => {
        mesh = buildHero(Object.fromEntries(MESH_MUSCLES.map((id) => [id, look.muscles[id].growth])));
        uploadMesh(); uploadColors(); focus(look.selected);
        canvas.classList.add('ready');
      }, 30);
    },
    /** Показывает другую сторону: спереди или сзади. */
    flip() { turnTo(Math.cos(now.angle) > 0 ? Math.PI - 0.35 : -0.35); play(); },
    set angle(a) { now.angle = a; goal = {}; speed = 0; draw(); },
  };
}
