import {
  ACTIVITIES, EFFORTS, GENDERS, KINDS, byDay, dateKey, dayStatus, editSet, exerciseStats, isBetter, kindName, monthCells, normalizeData,
  parseKey, parseNumber, planFor, removeExercise, skippedCount, stepValue, togglePlanDay, validMinutes,
  validReps, validWeight,
} from './logic.js';
import { MUSCLES, bodyHtml } from './body.js';
import { BOSSES, RULES, computeGame, rewards, setShares } from './game.js';
import { createHero } from './hero.js';
import { isApp, onBackButton, openStorage, shareFile } from './platform.js';
import { createStore } from './store.js';
import {
  activeWorkout, clock, closeForgotten, deleteWorkout, duration, finishWorkout, recordSet, removeSet,
  setsOfWorkout, totals, workoutDay, workoutMuscles,
} from './workout.js';

// На github.io память общая для всех сайтов владельца: у каждой папки свой ключ. В корне ключ прежний.
const folder = location.pathname.replace(/[^/]*$/, '');
const KEY = `gym-tracker-v1${folder === '/' ? '' : folder}`;
const muscleIds = MUSCLES.map((m) => m.id);
const main = document.querySelector('main');
const sheet = document.querySelector('#sheet');
const toastBox = document.querySelector('#toast');

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => String(n).replace('.', ',');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return `${n} ${one}`;
  return a >= 2 && a <= 4 && (b < 12 || b > 14) ? `${n} ${few}` : `${n} ${many}`;
};
const setsText = (n) => plural(n, 'подход', 'подхода', 'подходов');
const days = (n) => plural(n, 'день', 'дня', 'дней');
const hours = (n) => plural(Math.ceil(n), 'час', 'часа', 'часов');
const niceDate = (key) =>
  parseKey(key).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
const shortDate = (key) => parseKey(key).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const time = (ts) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
// Неразрывные пробелы: «75 кг × 6» не должно делиться между строками.
const setText = (s) => (s.weight > 0 ? `${num(s.weight)}\u00a0кг\u00a0×\u00a0${s.reps}` : `${s.reps}\u00a0повт.`);
const effortName = (id) => EFFORTS.find((e) => e.id === id).label;
const muscleName = (id) => MUSCLES.find((m) => m.id === id).name;

const SAVE_ERROR = 'Не сохранилось: память телефона переполнена или недоступна';
const store = createStore(await openStorage(KEY, () => toast(SAVE_ERROR)), KEY, muscleIds);
let data = store.data;
const now = new Date();
const ui = {
  tab: 'hero', muscle: null, choosing: null, // choosing — выбор персонажа: { gender, kind }
  draft: { id: null, weight: '', reps: '', effort: 'medium' },
  idea: null, // упражнение из подсказки: сохранится вместе с первым подходом
  year: now.getFullYear(), month: now.getMonth(), today: dateKey(),
};

/** Меняет записи и сохраняет их. При неудаче предупреждает, а записи остаются прежними. */
function change(edit) {
  const saved = store.change((d) => Object.assign(d, edit(d)));
  data = store.data;
  if (!saved) toast(SAVE_ERROR);
  return saved;
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  (sheet.open ? sheet : document.body).append(toastBox); // под открытой шторкой уведомление не нажать
  toastBox.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">Вернуть</button>' : ''}`;
  toastBox.classList.add('show');
  if (undo) toastBox.querySelector('button').onclick = () => { toastBox.classList.remove('show'); undo(); };
  toastTimer = setTimeout(() => toastBox.classList.remove('show'), 4500);
}

const findExercise = (id) => data.exercises.find((e) => e.id === id) ?? (ui.idea?.id === id ? ui.idea : undefined);
const setsOf = (id) => data.sets.filter((s) => s.exerciseId === id).sort((a, b) => a.ts - b.ts);
/** Упражнения, которыми пользовались недавно, идут первыми. */
const recentFirst = (list) => list.map((e) => [setsOf(e.id).at(-1)?.ts ?? 0, e]).sort((a, b) => b[0] - a[0]).map(([, e]) => e);

// ---------- Общие части ----------

const barHtml = (part) => `<span class="bar" aria-hidden="true"><i style="width:${Math.round(part * 100)}%"></i></span>`;
const xpText = (n) => Math.round(n).toLocaleString('ru-RU');
const percent = (part) => `${Math.max(1, Math.round(part * 100))}%`;

/** Подход-кнопка: нажатие открывает исправление и перенос. */
const pillsHtml = (sets) => `<div class="pills">${sets.map((s) =>
  `<button type="button" class="pill ${s.effort}" data-act="edit-set" data-id="${esc(s.id)}" aria-label="${setText(s)}, ${effortName(s.effort)}. Исправить">${setText(s)}</button>`).join('')}</div>`;

const setsByExercise = (sets) => [...new Set(sets.map((s) => s.exerciseId))].map((id) =>
  `<h3>${esc(findExercise(id).name)}</h3>${pillsHtml(sets.filter((s) => s.exerciseId === id))}`).join('');

const stepperHtml = (field, label, step, mode, value) => `<div class="field"><label for="f-${field}">${label}</label>
  <div class="stepper"><button type="button" data-act="step" data-step="${-step}" data-min="${field === 'reps' ? 1 : 0}" aria-label="${label}: меньше">−</button>
  <input id="f-${field}" name="${field}" inputmode="${mode}" autocomplete="off" placeholder="0" value="${esc(value)}">
  <button type="button" data-act="step" data-step="${step}" data-min="${field === 'reps' ? 1 : 0}" aria-label="${label}: больше">+</button></div></div>`;

/** Вес, повторы и усилие: одинаковы при записи и при исправлении. */
const setFields = (v) => `<div class="two">${stepperHtml('weight', 'Вес, кг', 2.5, 'decimal', v.weight)}${stepperHtml('reps', 'Повторы', 1, 'numeric', v.reps)}</div>
  <fieldset><legend>Как было</legend><div class="efforts">${EFFORTS.map((e) =>
    `<label class="${e.id}"><input type="radio" name="effort" value="${e.id}" ${v.effort === e.id ? 'checked' : ''}><span>${e.label}</span></label>`).join('')}</div></fieldset>`;

/** Читает форму подхода. Возвращает null и показывает, что не так. */
function readSet(form) {
  const text = (n) => form.elements[n].value.trim();
  const weight = text('weight') === '' ? 0 : parseNumber(text('weight')), reps = parseNumber(text('reps'));
  if (weight === null || !validWeight(weight)) { toast('Вес должен быть числом от 0 до 1000'); return null; }
  if (reps === null || !validReps(reps)) { toast('Повторы должны быть целым числом от 1'); return null; }
  return { weight, reps, effort: form.elements.effort.value };
}

const totalsHtml = (sets, ms) => {
  const { count, volume } = totals(sets);
  return `<dl class="stats"><div><dt>Время</dt><dd>${duration(ms)}</dd></div>
    <div><dt>Подходы</dt><dd>${count}</dd></div>
    <div><dt>Поднято</dt><dd>${volume ? `${volume.toLocaleString('ru-RU')} кг` : '—'}</dd></div></dl>`;
};

function statsHtml(ex) {
  const { record, maxWeight, comfort, estimated } = exerciseStats(ex, data.sets);
  const comfortText = !comfort ? '—' : comfort.weight > 0 ? `${num(comfort.weight)} кг` : `${comfort.reps} повт.`;
  return `<dl class="stats">
    <div><dt>Рекорд</dt><dd>${record ? setText(record) : '—'}</dd></div>
    <div><dt>Макс. вес</dt><dd>${maxWeight ? `${num(maxWeight)} кг` : '—'}</dd></div>
    <div><dt>Комфортный</dt><dd>${estimated ? '≈ ' : ''}${comfortText}</dd></div></dl>`;
}

/** Состояние мышцы или выносливости: идёт ли откат и сколько до него осталось. */
function fadeText(t) {
  if (t.idle === null) return '';
  if (t.safe < 0) return `Перерыв ${days(t.idle)}, −${percent(t.lost)}`;
  if (t.lost > 0) return `Возвращается ×${RULES.memory}, ещё ${percent(t.lost)}`;
  return t.safe <= 7 ? `Откат через ${days(t.safe + 1)}` : '';
}

// ---------- Герой ----------

const rankColors = new Map();
function rankColor(rank) {
  if (!rankColors.has(rank)) {
    const probe = document.createElement('i');
    probe.className = `rank-${rank}`;
    document.body.append(probe);
    rankColors.set(rank, getComputedStyle(probe).getPropertyValue('--r').trim());
    probe.remove();
  }
  return rankColors.get(rank);
}

const hero = createHero((id) => { if (!ui.choosing) selectMuscle(id === ui.muscle ? null : id); });
hero?.canvas.addEventListener('herofailed', () => render());
const TURN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15a9 9 0 1 1-2.1-9.4L22.5 9.5M22.5 4v5.5H17"/></svg>';
const KIND_COLORS = { berserk: '#ff7a5c', mage: '#a98bff', archer: '#5fe08a' };

/** 25-й уровень мышцы — полный размер. Первые уровни заметнее следующих. */
const growth = (level) => Math.min(1, ((level - 1) / 24) ** 0.7);

function showHero(game) {
  const stage = main.querySelector('#stage');
  if (!stage) return;
  if (!hero || hero.failed) { // нет WebGL2 или модели не загрузились: плоская фигура
    stage.innerHTML = bodyHtml(ui.muscle ? [ui.muscle] : [], (id) => (game.muscles[id].idle === null ? '' : `rank-${game.muscles[id].rank}`));
    return;
  }
  stage.prepend(hero.canvas);
  hero.canvas.setAttribute('role', 'img');
  hero.canvas.setAttribute('aria-label', 'Фигура героя. Мышцу можно выбрать и кнопками ниже.');
  hero.show({
    ...(ui.choosing ?? data.hero), accent: ui.choosing ? KIND_COLORS[ui.choosing.kind] : rankColor(game.hero.rank), selected: ui.choosing ? null : ui.muscle,
    muscles: Object.fromEntries(muscleIds.map((id) => {
      const t = game.muscles[id];
      return [id, { color: t.idle === null ? null : rankColor(t.rank), fading: t.safe !== null && t.safe < 0, growth: growth(t.level), charge: t.charge }];
    })),
  });
}

/** Полоска заряда есть только у мышцы, которая ещё отдыхает. */
const chipHtml = (m, { charge }) => `<button type="button" data-act="muscle" data-id="${m.id}" aria-pressed="${m.id === ui.muscle}"
  ${charge < 1 ? `class="tired" style="--charge: ${percent(charge)}" aria-label="${m.name}, заряд ${percent(charge)}"` : ''}>${m.name}</button>`;

const chipsHtml = (muscles) => `<div class="chips" role="group" aria-label="Мышцы">
  ${MUSCLES.map((m) => chipHtml(m, muscles[m.id])).join('')}
  <button type="button" data-act="new-activity">Кардио и спорт</button></div>`;

/** «4 подхода, до 80 кг × 10» */
const summary = (sets) => `${setsText(sets.length)}, до ${setText(sets.reduce((best, s) => (isBetter(s, best) ? s : best), null))}`;

/** Строка упражнения: нажал — и можно записывать. */
function exerciseRow(ex) {
  const [date, last] = byDay(setsOf(ex.id))[0] ?? [];
  const when = date === ui.today ? 'Сегодня' : date && shortDate(date);
  return `<button type="button" class="row-card" data-act="open" data-id="${esc(ex.id)}">
    <span><strong>${esc(ex.name)}</strong><small>${last ? `${when}: ${summary(last)}` : 'Ещё не записывалось'}</small></span><i aria-hidden="true">+</i></button>`;
}

function musclePanel(id, t) {
  const list = recentFirst(data.exercises.filter((e) => e.muscle === id));
  const names = list.map((e) => e.name);
  const ideas = MUSCLES.find((m) => m.id === id).ideas.filter((n) => !names.includes(n));
  return `<section class="rank-${t.rank}"><div class="row"><h2>${muscleName(id)}</h2>
      <span class="level">${t.rank}\u00a0${t.level}</span><button type="button" class="x" data-act="muscle" data-id="" aria-label="Показать всего героя">×</button></div>
    ${barHtml(t.progress)}<p class="hint">${fadeText(t) || `До ${t.level + 1}-го уровня: ${xpText(Math.max(1, t.left))} опыта`}</p>
    ${t.charge < 1 ? `<div class="charge"><p class="row"><strong>Заряд ${percent(t.charge)}</strong><small>полный через ${hours(t.left)}</small></p>${barHtml(t.charge)}
      ${t.worth < 0.995 ? `<p class="hint">Мышца ещё не отдохнула: сегодня опыта на ${percent(1 - t.worth)} меньше.</p>` : ''}</div>` : ''}
    ${list.map(exerciseRow).join('')}
    ${ideas.length ? `<h3>${list.length ? 'Добавить ещё' : 'Выбери упражнение'}</h3><div class="ideas">${ideas.map((n) =>
      `<button type="button" data-act="idea" data-id="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    <form id="own-form" class="own"><input name="name" maxlength="60" autocomplete="off" aria-label="Название своего упражнения" placeholder="Своё упражнение">
      <button class="secondary">Добавить</button></form></section>`;
}

function todayPanel(live) {
  const sets = setsOfWorkout(data, live.id);
  return `<section><h2>Сегодня</h2>${[...new Set(sets.map((s) => s.exerciseId))].reverse().map((id) => `<div class="card">
      <button type="button" class="card-title" data-act="open" data-id="${esc(id)}"><span><strong>${esc(findExercise(id).name)}</strong><small>${muscleName(findExercise(id).muscle)}</small></span><i aria-hidden="true">+</i></button>
      ${pillsHtml(sets.filter((s) => s.exerciseId === id))}</div>`).join('')}
    <p class="hint">Ошибся? Нажми на подход: его можно исправить или перенести в другое упражнение.</p></section>`;
}

const bossLeft = (b) => Math.max(0, Math.ceil(b.health - b.damage));

/** Полоса босса над героем: нажатие рассказывает о нём подробнее. */
const bossBar = (b) => `<button type="button" class="boss${b.won ? ' won' : ''}" data-act="boss">
  <span class="face" aria-hidden="true">${b.face}</span>
  <span><span class="row"><strong>${b.name}</strong><small>${b.won ? 'повержен' : days(b.days)}</small></span>
    ${barHtml(b.won ? 0 : bossLeft(b) / b.health)}</span></button>`;

const dyeHtml = (b) => `<i class="dye" style="background: ${b.color}" aria-hidden="true"></i>`;

/** Выбор персонажа: при первом запуске и из раздела «Прогресс». */
function chooseScreen() {
  const { gender, kind, color } = ui.choosing, { trophies } = computeGame(data, ui.today), about = KINDS.find((k) => k.id === kind).about;
  const options = (list, act, value) => list.map((x) => `<button type="button" data-act="${act}" data-id="${x.id}" aria-pressed="${x.id === value}">${act === 'choose-kind' ? kindName({ gender, kind: x.id }) : x.label}</button>`).join('');
  return `<header class="choose-title"><h1>Выбери персонажа</h1>${data.hero ? '<button type="button" class="x" data-act="choose-cancel" aria-label="Закрыть">×</button>' : ''}</header>
    <div id="stage" class="choose" style="--r: ${KIND_COLORS[kind]}"><button type="button" class="flip" data-act="flip" aria-label="Повернуть героя">${TURN}</button></div>
    <div style="--r: ${KIND_COLORS[kind]}">
      <div class="switch" role="group" aria-label="Пол">${options(GENDERS, 'choose-gender', gender)}</div>
      <div class="switch" role="group" aria-label="Класс">${options(KINDS, 'choose-kind', kind)}</div>
      ${trophies.length ? `<div class="dyes" role="group" aria-label="Цвет одежды"><button type="button" data-act="choose-color" data-id="" aria-pressed="${!color}">Свой</button>
        ${BOSSES.slice(0, trophies.length).map((b) => `<button type="button" data-act="choose-color" data-id="${b.color}" aria-pressed="${b.color === color}" aria-label="${b.dye}">${dyeHtml(b)}</button>`).join('')}</div>` : ''}
      <p class="about">${about}</p>
      <button type="button" class="primary" data-act="choose-done">${data.hero ? 'Сохранить' : 'Начать'}</button></div>`;
}

function heroScreen(game) {
  const { hero: h, streak } = game, live = activeWorkout(data);
  const recent = recentFirst(data.exercises.filter((e) => setsOf(e.id).length)).slice(0, 5);
  return `<header class="hero"><div class="badge" role="img" aria-label="Ранг ${h.rank}">${h.rank}</div>
      <div><h1>Уровень ${h.level}</h1>${barHtml(h.progress)}<p>До ${h.level + 1}-го: ${xpText(Math.max(1, h.left))} опыта</p></div>
      ${streak ? `<div class="streak"><b>${streak}</b>${plural(streak, 'неделя', 'недели', 'недель').replace(/^\d+ /, '')}<br>подряд</div>` : ''}</header>
    ${bossBar(game.boss)}
    <div id="stage" class="${ui.muscle ? 'focus' : ''}">${hero ? '<button type="button" class="flip" data-act="flip" aria-label="Повернуть героя">' + TURN + '</button>' : ''}</div>
    ${chipsHtml(game.muscles)}
    ${!ui.muscle && game.comeback ? `<p class="note">Был пропуск, это не страшно. Тренировка от ${RULES.planMinutes} минут сегодня даст <b>+${RULES.comeback} опыта</b> за возвращение.</p>` : ''}
    ${ui.muscle ? musclePanel(ui.muscle, game.muscles[ui.muscle])
    : live && setsOfWorkout(data, live.id).length ? todayPanel(live)
    : recent.length ? `<section><h2>Продолжить</h2>${recent.map(exerciseRow).join('')}</section>`
    : '<p class="hint start">Нажми на мышцу, выбери упражнение и запиши подход. Тренировка начнётся сама.</p>'}`;
}

function selectMuscle(id) {
  ui.muscle = id || null;
  ui.tab = 'hero';
  render();
  if (!ui.muscle) return;
  const chips = main.querySelector('.chips'), chip = chips.querySelector('[aria-pressed=true]');
  chips.scrollLeft = chip.offsetLeft - (chips.clientWidth - chip.offsetWidth) / 2;
  scrollTo({ top: main.querySelector('#stage').offsetTop - 8, behavior: 'smooth' });
}

// ---------- История ----------

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const STATUS = { done: 'тренировка', missed: 'пропуск', planned: 'по плану', '': '' };
const MARK = { done: '✓', missed: '✕', planned: '•', '': '' };
const workoutTitle = (w) => (workoutMuscles(data, w.id).length ? workoutMuscles(data, w.id) : w.muscles).map(muscleName).join(', ') || 'Тренировка';

function historyScreen() {
  const cells = monthCells(ui.year, ui.month);
  const status = Object.fromEntries(cells.filter(Boolean).map((k) => [k, dayStatus(data, k, ui.today)]));
  const count = (s) => Object.values(status).filter((v) => v === s).length;
  const plan = planFor(data.plan, ui.today);
  const past = data.workouts.filter((w) => w.end).reverse();
  const title = new Date(ui.year, ui.month, 1).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
  return `<header><h1>История</h1></header>
    <section class="panel">
      <div class="row month"><button type="button" class="nav" data-act="month" data-step="-1" aria-label="Предыдущий месяц">‹</button>
        <h2>${title}</h2><button type="button" class="nav" data-act="month" data-step="1" aria-label="Следующий месяц">›</button></div>
      <div class="grid head" aria-hidden="true">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="grid">${cells.map((k) => !k ? '<span></span>' :
        `<button type="button" class="day ${status[k]}${k === ui.today ? ' today' : ''}" data-act="day" data-id="${k}" ${k > ui.today ? 'disabled' : ''}
          aria-label="${niceDate(k)}${status[k] ? `, ${STATUS[status[k]]}` : ''}"><span>${Number(k.slice(8))}</span><i>${MARK[status[k]]}</i></button>`).join('')}</div>
      <p class="totals"><span class="ok">✓ ${plural(count('done'), 'тренировка', 'тренировки', 'тренировок')}</span>
        <span class="bad">✕ ${plural(count('missed'), 'пропуск', 'пропуска', 'пропусков')}</span></p>
      ${status[ui.today] !== undefined && status[ui.today] !== 'done' ? '<button type="button" class="secondary" data-act="check-in">Отметить сегодня без подходов</button>' : ''}
    </section>
    <section><h2>Дни тренировок</h2>
      <div class="week">${WEEK.map((w, i) => `<button type="button" data-act="plan" data-id="${i}" aria-pressed="${plan.includes(i)}">${w}</button>`).join('')}</div>
      <p class="hint">Если в выбранный день не было тренировки, он станет пропуском. Прошедший день можно исправить нажатием.</p></section>
    ${past.length ? `<section><h2>Прошлые тренировки</h2>${past.slice(0, 20).map((w) =>
      `<button type="button" class="card" data-act="workout" data-id="${esc(w.id)}"><small>${niceDate(workoutDay(w))}, ${time(w.start)}</small>
        <strong>${workoutTitle(w)}</strong>${totalsHtml(setsOfWorkout(data, w.id), w.end - w.start)}</button>`).join('')}</section>` : ''}
    <section><h2>Резервная копия</h2>
      <div class="two"><button type="button" class="secondary" data-act="export">Сохранить</button>
      <button type="button" class="secondary" data-act="import">Загрузить</button></div>
      <p class="hint">Записи хранятся только на этом телефоне.</p></section>`;
}

// ---------- Прогресс ----------

const trackHtml = (name, t) => `<span class="row"><strong>${name}</strong><span class="level">${t.rank}\u00a0${t.level}</span></span>
  ${barHtml(t.progress)}${fadeText(t) ? `<small>${fadeText(t)}</small>` : ''}`;
const activityName = (type) => ACTIVITIES.find((a) => a.id === type).label;

function achievementHtml(a) {
  const count = a.goal > 1 && !a.done ? `<small>${num(Math.floor(a.value * 10) / 10)} из ${a.goal}</small>` : '';
  return `<li class="${a.done ? 'done' : ''}"><strong>${a.name}</strong><small>${a.text}</small>${a.done ? '' : barHtml(a.value / a.goal)}${count}</li>`;
}

/** Побеждённые боссы по порядку, следующие пока скрыты. */
const trophiesHtml = (won) => `<ul class="trophies">${BOSSES.map((b, i) => (i < won
  ? `<li><span class="face" aria-hidden="true">${b.face}</span><small>${b.name}</small></li>`
  : '<li class="locked"><span class="face" aria-hidden="true">?</span><small>Ещё впереди</small></li>')).join('')}</ul>`;

function progressScreen({ muscles, endurance, achievements, trophies }) {
  const recent = data.activities.toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 5);
  const opened = achievements.filter((a) => a.done);
  const closest = achievements.filter((a) => !a.done).sort((a, b) => b.value / b.goal - a.value / a.goal);
  return `<header class="row"><h1>Прогресс</h1></header>
    <button type="button" class="row-card" data-act="choose"><span><strong>${kindName(data.hero)}</strong><small>Сменить персонажа${trophies.length ? ' или цвет одежды' : ''}, уровни останутся</small></span><i aria-hidden="true">›</i></button>
    <section><h2>Мышцы</h2>
      <div class="tracks">${MUSCLES.map((m) => `<button type="button" class="track rank-${muscles[m.id].rank}" data-act="muscle" data-id="${m.id}">${trackHtml(m.name, muscles[m.id])}</button>`).join('')}</div></section>
    <section><h2>Кардио и спорт</h2>
      <div class="track rank-${endurance.rank}">${trackHtml('Выносливость', endurance)}</div>
      <button type="button" class="primary" data-act="new-activity">Записать занятие</button>
      ${recent.length ? `<ul class="list">${recent.map((a) => `<li><b>${activityName(a.type)}, ${a.minutes} мин</b><span class="when">${shortDate(a.date)}</span>
        <button type="button" class="x" data-act="del-activity" data-id="${esc(a.id)}" aria-label="Удалить: ${activityName(a.type)}, ${niceDate(a.date)}">×</button></li>`).join('')}</ul>` : ''}</section>
    <section><h2>Побеждённые боссы: ${trophies.length}</h2>${trophiesHtml(trophies.length)}</section>
    <section><h2>Достижения: ${opened.length} из ${achievements.length}</h2>
      <ul class="awards">${[...opened, ...closest].map(achievementHtml).join('')}</ul></section>
    <details><summary>Как считается опыт</summary>
      <ul>
        <li>Подход «легко» или «средне»: ${RULES.set.easy}, «тяжело» или «до отказа»: ${RULES.set.hard}.</li>
        <li>После ${RULES.fullSets} подходов на одну мышцу за день идёт половина.</li>
        <li>Рекорд прошлых дней побит: +${RULES.record}. Тренировка в день по плану, не короче ${RULES.planMinutes} минут: +${RULES.plan}.</li>
        <li>Первая тренировка после пропуска, тоже от ${RULES.planMinutes} минут: +${RULES.comeback}.</li>
        <li>На подход с отдыхом нужно хотя бы ${num(RULES.setMinutes)} минуты. Если записывать быстрее, опыта будет меньше.</li>
        <li>За минуту: бег и кардио ${num(RULES.activity.cardio)}, командная игра ${num(RULES.activity.team)}, растяжка или дом ${num(RULES.activity.home)}. За день засчитывается до ${RULES.activityMinutes} минут каждого занятия.</li>
      </ul>
      <h3>Заряд мышцы</h3>
      <ul>
        <li>Подход забирает заряд, время возвращает. Обычная тренировка мышцы восстановится примерно за сутки, подходы до отказа — за двое, очень большой объём — за трое.</li>
        <li>Мышца с неполным зарядом даёт меньше опыта, но не меньше половины. Уровень от этого не падает.</li>
      </ul>
      <h3>Босс недели</h3>
      <ul>
        <li>Весь опыт с понедельника по воскресенье — это урон боссу.</li>
        <li>Его здоровье — ${RULES.boss.share * 100}% твоей обычной недели. После перерыва он слабее.</li>
        <li>Победа: +${RULES.boss.reward} опыта и новый цвет одежды. Не успеешь — он вернётся через неделю, ничего не пропадёт.</li>
      </ul>
      <h3>Что будет при перерыве</h3>
      <ul>
        <li>Сила держится ${RULES.strength.after} день, потом уходит по ${num(RULES.strength.perDay * 100)}% в день.</li>
        <li>Выносливость держится ${RULES.endurance.after} дней, потом уходит по ${num(RULES.endurance.perDay * 100)}% в день.</li>
        <li>Больше половины не пропадёт, а потерянное возвращается вдвое быстрее: это мышечная память.</li>
      </ul>
      <p class="hint">Сроки отдыха и перерывов взяты из исследований, точные числа округлены для игры. У каждого человека они немного свои. Если болит сустав или боль резкая, это не усталость: отдохни и покажись врачу.</p></details>`;
}

// ---------- Шторки ----------
// Открытые шторки лежат стопкой: «Назад» возвращает к предыдущей.

let stack = [];
const titleHtml = (text) => `<div class="row title">${stack.length > 1 ? '<button type="button" class="back" data-act="back" aria-label="Назад">‹</button>' : ''}
  <h2>${text}</h2><button type="button" class="x" data-act="close" aria-label="Закрыть">×</button></div>`;

const views = {
  boss() {
    const { boss: b, trophies } = computeGame(data, ui.today), left = bossLeft(b);
    return `${titleHtml(b.name)}
      <div class="foe${b.won ? ' won' : ''}"><span class="face" aria-hidden="true">${b.face}</span><p>${b.story}</p>${barHtml(b.won ? 0 : left / b.health)}
        <p><b>${b.won ? 'Повержен!' : `Осталось ${xpText(left)} из ${xpText(b.health)}`}</b></p></div>
      <p class="hint">${b.won ? 'Следующий босс придёт в понедельник.'
      : `Каждое очко опыта на этой неделе — удар. Хватит примерно ${plural(Math.ceil(left / RULES.set.hard), 'тяжёлого подхода', 'тяжёлых подходов', 'тяжёлых подходов')}. ${b.days > 1 ? `Времени ${days(b.days)}, считая сегодня` : 'Сегодня последний день'}. Не успеешь — он вернётся, опыт и уровни останутся.`}</p>
      <h3>Награда</h3><ul class="list"><li><b>Опыт</b><span class="when">+${RULES.boss.reward}</span></li>
        ${trophies.length - b.won < BOSSES.length ? `<li><b>${b.dye} цвет одежды</b><span class="when">${dyeHtml(b)}</span></li>` : ''}</ul>
      <button type="button" class="primary" data-act="${b.won ? 'choose' : 'close'}">${b.won ? 'Примерить цвет' : 'В бой'}</button>`;
  },
  exercise(id) {
    const ex = findExercise(id);
    if (!ex) return null;
    if (ui.draft.id !== id) fillDraft(id);
    const past = byDay(setsOf(id)), today = past.find(([d]) => d === ui.today)?.[1] ?? [];
    const older = past.filter(([d]) => d !== ui.today).slice(0, 12);
    return `${titleHtml(esc(ex.name))}
      ${statsHtml(ex)}
      ${today.length ? `<h3>Сегодня: ${setsText(today.length)}</h3>${pillsHtml(today)}` : ''}
      <form id="set-form" data-id="${esc(id)}" novalidate>${setFields(ui.draft)}
        <button class="primary">Записать ${today.length + 1}-й подход</button></form>
      ${older.length ? `<details><summary>История</summary>${older.map(([d, sets]) => `<h3>${niceDate(d)}</h3>${pillsHtml(sets)}`).join('')}</details>` : ''}
      ${ex === ui.idea ? '' : `<button type="button" class="link" data-act="edit-exercise" data-id="${esc(id)}">Изменить упражнение или мышцу</button>`}`;
  },
  set(id) {
    const s = data.sets.find((x) => x.id === id);
    if (!s) return null;
    const beside = data.sets.filter((x) => x !== s && x.exerciseId === s.exerciseId && x.date === s.date).length;
    const groups = MUSCLES.map((m) => {
      const own = data.exercises.filter((e) => e.muscle === m.id), names = own.map((e) => e.name);
      return `<optgroup label="${m.name}">${own.map((e) => `<option value="${esc(e.id)}" ${e.id === s.exerciseId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
        ${m.ideas.filter((n) => !names.includes(n)).map((n) => `<option value="new|${m.id}|${esc(n)}">${esc(n)} (новое)</option>`).join('')}</optgroup>`;
    }).join('');
    return `${titleHtml('Исправить подход')}
      <form id="edit-set-form" data-id="${esc(id)}" data-exercise="${esc(s.exerciseId)}" novalidate>
        <div class="field"><label for="s-exercise">Упражнение</label><select id="s-exercise" name="exercise">${groups}</select></div>
        ${beside ? `<label class="check" hidden><input type="checkbox" name="together" checked><span>Перенести и остальные подходы за этот день (${beside})</span></label>` : ''}
        ${setFields({ ...s, weight: num(s.weight) })}
        <button class="primary">Сохранить</button>
        <button type="button" class="danger" data-act="del-set" data-id="${esc(id)}">Удалить подход</button></form>`;
  },
  'edit-exercise'(id) {
    const ex = findExercise(id);
    if (!ex) return null;
    const field = (name, label, value, mode) =>
      `<div class="field"><label for="e-${name}">${label}</label><input id="e-${name}" name="${name}" inputmode="${mode}" autocomplete="off" value="${esc(value ?? '')}"></div>`;
    return `${titleHtml('Упражнение')}
      <form id="exercise-form" data-id="${esc(id)}" novalidate>
        ${field('name', 'Название', ex.name, 'text')}
        <div class="field"><label for="e-muscle">Мышца</label><select id="e-muscle" name="muscle">${MUSCLES.map((m) =>
          `<option value="${m.id}" ${m.id === ex.muscle ? 'selected' : ''}>${m.name}</option>`).join('')}</select></div>
        <p class="hint">Все подходы и опыт перейдут к новой мышце.</p>
        <h3>Свои веса, если уже знаешь</h3>
        <div class="two">${field('weight', 'Рекорд, кг', ex.record && num(ex.record.weight), 'decimal')}${field('reps', 'На сколько раз', ex.record?.reps, 'numeric')}</div>
        ${field('comfort', 'Комфортный вес, кг', ex.comfort && num(ex.comfort), 'decimal')}
        <p class="error" role="alert"></p>
        <button class="primary">Сохранить</button>
        <button type="button" class="danger" data-act="del-exercise" data-id="${esc(id)}">Удалить упражнение</button></form>`;
  },
  activity: () => `${titleHtml('Кардио и спорт')}<form id="activity-form" novalidate>
    <fieldset><legend>Что делал</legend><div class="kinds">${ACTIVITIES.map((a, i) =>
      `<label><input type="radio" name="type" value="${a.id}" ${i ? '' : 'checked'}><span>${a.label}<small>+${num(RULES.activity[a.id])} в минуту</small></span></label>`).join('')}</div></fieldset>
    <div class="two"><div class="field"><label for="a-minutes">Минут</label><input id="a-minutes" name="minutes" inputmode="numeric" autocomplete="off" placeholder="30"></div>
      <div class="field"><label for="a-date">Когда</label><input id="a-date" name="date" type="date" max="${ui.today}" value="${ui.today}"></div></div>
    <p class="error" role="alert"></p>
    <button class="primary">Записать</button></form>`,
  finish() {
    const workout = activeWorkout(data);
    if (!workout) return null; // завершили в другой вкладке
    const sets = setsOfWorkout(data, workout.id), end = Date.now(), last = sets.at(-1)?.ts;
    const late = last && end - last > 15 * 60000; // похоже, завершить забыли сразу
    const button = (at, label, kind) => `<button type="button" class="${kind}" data-act="finish-at" data-id="${at}">${label}</button>`;
    return `${titleHtml('Завершить тренировку?')}
      ${!sets.length ? `<p class="hint">Подходов ещё нет, поэтому тренировка не сохранится.</p>${button(end, 'Закончить без записи', 'primary')}`
      : late ? `${totalsHtml(sets, last - workout.start)}<p class="hint">Последний подход был в ${time(last)}. По умолчанию время считается до него.</p>
          ${button(last, `Завершить в ${time(last)}`, 'primary')}${button(end, `Завершить сейчас, ${duration(end - workout.start)}`, 'secondary')}`
      : `${totalsHtml(sets, end - workout.start)}${button(end, 'Завершить', 'primary')}`}`;
  },
  reward(id) {
    const workout = data.workouts.find((w) => w.id === id);
    if (!workout) return null;
    const game = computeGame(data, ui.today), { xp, levels, achievements, trophy, comeback } = rewards(computeGame(deleteWorkout(data, id), ui.today), game);
    const shares = setShares(data), fast = setsOfWorkout(data, id).filter((s) => shares.get(s.id) < 1).length;
    return `${titleHtml('Тренировка сохранена')}
      <p class="gain">+${xpText(xp)} опыта</p>
      ${fast ? `<p class="hint">${setsText(fast)} ${fast === 1 ? 'записан' : 'записаны'} слишком быстро, поэтому опыта меньше. На подход с отдыхом нужно хотя бы ${num(RULES.setMinutes)} минуты.</p>` : ''}
      ${trophy ? `<div class="foe won"><span class="face" aria-hidden="true">${trophy.face}</span><p><b>${trophy.name}: победа!</b></p>
        <p>+${RULES.boss.reward} опыта, ${trophy.dye.toLowerCase()} цвет одежды ${dyeHtml(trophy)}</p></div>`
      : game.boss.won ? '' : `<p class="hint">${game.boss.name}: осталось ${xpText(bossLeft(game.boss))} из ${xpText(game.boss.health)}.</p>`}
      ${comeback ? `<p class="hint">В том числе +${RULES.comeback} за возвращение после пропуска.</p>` : ''}
      ${totalsHtml(setsOfWorkout(data, id), workout.end - workout.start)}
      ${levels.length ? `<h3>Новый уровень</h3><ul class="list">${levels.map((l) =>
        `<li><b>${l.name}</b><span class="when">${l.from} → ${l.to}${l.rank ? `, ранг ${l.rank}` : ''}</span></li>`).join('')}</ul>` : ''}
      ${achievements.length ? `<h3>Новые достижения</h3><ul class="awards">${achievements.map(achievementHtml).join('')}</ul>` : ''}
      <button type="button" class="primary" data-act="close">Отлично</button>`;
  },
  workout(id) {
    const workout = data.workouts.find((w) => w.id === id);
    if (!workout) return null;
    const sets = setsOfWorkout(data, id);
    return `${titleHtml(niceDate(workoutDay(workout)))}
      <p class="hint">${workoutTitle(workout)}, ${time(workout.start)}–${time(workout.end)}</p>
      ${totalsHtml(sets, workout.end - workout.start)}${setsByExercise(sets)}
      <button type="button" class="danger" data-act="del-workout" data-id="${esc(id)}">Удалить тренировку</button>`;
  },
  day(key) {
    const sets = data.sets.filter((s) => s.date === key).sort((a, b) => a.ts - b.ts);
    const status = dayStatus(data, key, ui.today);
    const option = (mark, label, on) =>
      `<button type="button" class="secondary" data-act="mark" data-id="${mark}" data-day="${key}" aria-pressed="${on}">${label}</button>`;
    return `${titleHtml(niceDate(key))}
      ${data.workouts.filter((w) => w.end && workoutDay(w) === key).map((w) => `<p class="hint">Тренировка ${time(w.start)}–${time(w.end)}, ${duration(w.end - w.start)}</p>`).join('')}
      ${data.activities.filter((a) => a.date === key).map((a) => `<p class="hint">${activityName(a.type)}, ${a.minutes} мин</p>`).join('')}
      ${sets.length ? setsByExercise(sets)
      : `<div class="stack">${option('done', '✓ Тренировался', status === 'done')}${option('missed', '✕ Пропуск', status === 'missed')}${option('rest', 'День отдыха', !status || status === 'planned')}</div>`}`;
  },
};

function renderSheet() {
  let html = null;
  while (stack.length && (html = views[stack.at(-1).type](stack.at(-1).id)) === null) stack.pop();
  if (!stack.length) { if (sheet.open) sheet.close(); return; }
  const key = JSON.stringify(stack.at(-1)), top = sheet.dataset.view === key ? sheet.scrollTop : 0;
  sheet.innerHTML = html;
  sheet.dataset.view = key;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = top;
}
const show = (type, id = '') => { stack.push({ type, id }); renderSheet(); };
const back = () => { stack.pop(); renderSheet(); };
const closeSheet = () => { stack = []; renderSheet(); };
// Событие приходит с задержкой: к этому времени могла открыться следующая шторка.
sheet.addEventListener('close', () => { if (!sheet.open) stack = []; });

// ---------- Отрисовка ----------

function render() {
  const chips = main.querySelector('.chips')?.scrollLeft ?? 0;
  const live = activeWorkout(data), game = computeGame(data, ui.today);
  if (!data.hero) ui.choosing ??= { gender: 'female', kind: 'berserk' };
  document.body.className = `rank-${game.hero.rank}${ui.choosing ? ' choosing' : ''}`;
  main.innerHTML = ui.choosing ? chooseScreen() : ui.tab === 'history' ? historyScreen() : ui.tab === 'progress' ? progressScreen(game) : heroScreen(game);
  if (main.querySelector('.chips')) main.querySelector('.chips').scrollLeft = chips;
  showHero(game);
  document.querySelectorAll('[data-act="tab"]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.id === ui.tab));
  const sets = live ? setsOfWorkout(data, live.id) : [];
  document.querySelector('#live').innerHTML = !live ? '' : `<div class="live"><p><b role="timer" aria-label="Время тренировки" data-clock="${live.start}"></b>
    <small>${setsText(sets.length)}${sets.length ? `, отдых <span data-clock="${sets.at(-1).ts}"></span>` : ''}</small></p>
    <button type="button" data-act="finish">Завершить</button></div>`;
  tick();
}

/** Обновляет часы, не перерисовывая экран: иначе сбивался бы ввод. */
function tick() {
  const at = Date.now();
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clock(at - el.dataset.clock); });
}

const refresh = () => { render(); renderSheet(); };

// ---------- Действия ----------

/** Подставляет в форму вес и повторы прошлого подхода. */
function fillDraft(id) {
  const last = setsOf(id).at(-1), { comfort } = exerciseStats(findExercise(id), data.sets);
  ui.draft = {
    id, weight: last ? num(last.weight) : comfort ? num(comfort.weight) : '',
    reps: last ? String(last.reps) : '10', effort: 'medium',
  };
}

/** Меняет записи и даёт вернуть всё, как было. */
function changeWithUndo(edit, text) {
  const { exercises, sets, workouts } = data;
  if (!change(edit)) return false;
  toastAfter = () => toast(text, () => { change(() => ({ exercises, sets, workouts })); refresh(); });
  return true;
}
let toastAfter = null; // показать после перерисовки, иначе шторка сотрёт уведомление
const flushToast = () => { toastAfter?.(); toastAfter = null; };

const actions = {
  tab: (id) => { if (id === 'hero' && ui.tab === 'hero') ui.muscle = null; ui.tab = id; render(); scrollTo(0, 0); },
  muscle: (id) => selectMuscle(id === ui.muscle && ui.tab === 'hero' ? null : id),
  flip: () => hero.flip(),
  boss: () => show('boss'),
  choose: () => { closeSheet(); ui.choosing = { ...data.hero }; render(); scrollTo(0, 0); hero?.front(); },
  'choose-gender': (gender) => { ui.choosing.gender = gender; render(); },
  'choose-kind': (kind) => { ui.choosing.kind = kind; render(); hero?.play('attack'); },
  'choose-color': (color) => { ui.choosing.color = color || undefined; render(); },
  'choose-cancel': () => { ui.choosing = null; render(); },
  'choose-done': () => {
    const picked = ui.choosing;
    if (!change(() => ({ hero: picked }))) return;
    ui.choosing = null; ui.tab = 'hero'; ui.muscle = null;
    render(); scrollTo(0, 0); hero?.play('attack');
  },
  open: (id) => { ui.draft.id = null; show('exercise', id); },
  idea: (name) => { ui.idea = { id: uid(), name, muscle: ui.muscle, record: null, comfort: null }; actions.open(ui.idea.id); },
  back, close: closeSheet,
  'edit-set': (id) => show('set', id),
  'edit-exercise': (id) => show('edit-exercise', id),
  step: (_, el) => {
    const input = el.parentElement.querySelector('input');
    input.value = num(stepValue(input.value, Number(el.dataset.step), Number(el.dataset.min)));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  },
  'del-set': (id) => { if (changeWithUndo((d) => removeSet(d, id), 'Подход удалён')) { refresh(); flushToast(); } },
  'del-exercise': (id) => {
    if (!confirm(`Удалить «${findExercise(id).name}» и все его подходы? Вернуть их будет нельзя, опыт за них тоже пропадёт. Дни тренировок в календаре останутся.`)) return;
    if (!change((d) => removeExercise(d, id))) return;
    closeSheet(); render(); toast('Упражнение удалено');
  },
  finish: () => show('finish'),
  'finish-at': (end) => {
    const live = activeWorkout(data);
    const saved = live && change((d) => finishWorkout(d, live.id, Number(end)));
    closeSheet();
    if (live && !saved) return;
    ui.muscle = null; ui.tab = 'hero';
    render(); scrollTo(0, 0);
    if (live) { show('reward', live.id); hero?.play('dance'); }
  },
  workout: (id) => show('workout', id),
  'del-workout': (id) => {
    if (!confirm('Удалить тренировку, все её подходы и опыт за них? Вернуть их будет нельзя.')) return;
    if (!change((d) => deleteWorkout(d, id))) return;
    closeSheet(); render(); toast('Тренировка удалена');
  },
  'new-activity': () => show('activity'),
  'del-activity': (id) => {
    const removed = data.activities.find((a) => a.id === id);
    if (!change((d) => ({ activities: d.activities.filter((a) => a.id !== id) }))) return;
    render();
    toast('Занятие удалено', () => { change((d) => ({ activities: [...d.activities, removed] })); render(); });
  },
  'check-in': () => { change((d) => ({ marks: { ...d.marks, [ui.today]: 'done' } })); render(); },
  day: (key) => show('day', key),
  mark: (mark, el) => { change((d) => ({ marks: { ...d.marks, [el.dataset.day]: mark } })); closeSheet(); render(); },
  plan: (id) => { change((d) => ({ plan: togglePlanDay(d.plan, Number(id), ui.today) })); render(); },
  month: (_, el) => {
    const d = new Date(ui.year, ui.month + Number(el.dataset.step), 1);
    ui.year = d.getFullYear(); ui.month = d.getMonth(); render();
  },
  export: exportData,
  import: () => document.querySelector('#import-file').click(),
};

async function exportData() {
  try { await shareFile(`trenirovki-${ui.today}.json`, JSON.stringify(data, null, 2)); }
  catch { toast('Не получилось сохранить копию'); }
}

/** Поля шторки браузер тоже считает самой шторкой, поэтому смотрим, куда попал палец. */
function outsideSheet(e) {
  const r = sheet.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

document.addEventListener('click', (e) => {
  if (e.target === sheet) { if (outsideSheet(e)) closeSheet(); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (refreshToday()) render(); // приложение могло остаться открытым после полуночи
  actions[el.dataset.act](el.dataset.id, el);
});

document.addEventListener('input', (e) => {
  const form = e.target.form;
  if (form?.id === 'set-form') ui.draft[e.target.name] = e.target.value;
  if (e.target.name === 'exercise') { // другое упражнение: предлагаем забрать и остальные подходы
    const check = form.querySelector('.check');
    if (check) check.hidden = e.target.value === form.dataset.exercise;
  }
});

const submits = {
  'set-form': addSet, 'edit-set-form': saveSet, 'exercise-form': saveExercise, 'activity-form': saveActivity,
  'own-form': (form) => {
    const name = form.elements.name.value.trim();
    if (!name) return toast('Впиши название упражнения');
    const same = data.exercises.find((e) => e.muscle === ui.muscle && e.name.toLowerCase() === name.toLowerCase());
    const id = same?.id ?? uid();
    if (!same && !change((d) => ({ exercises: [...d.exercises, { id, name, muscle: ui.muscle, record: null, comfort: null }] }))) return;
    render(); actions.open(id);
  },
};
document.addEventListener('submit', (e) => { e.preventDefault(); submits[e.target.id]?.(e.target); });

function addSet(form) {
  refreshToday();
  const values = readSet(form), ex = findExercise(form.dataset.id);
  if (!values) return;
  if (!ex) { closeSheet(); return toast('Это упражнение удалено в другой вкладке'); }
  const { record } = exerciseStats(ex, data.sets), before = computeGame(data, ui.today);
  const set = { id: uid(), exerciseId: ex.id, date: ui.today, ...values, ts: Date.now() };
  const isNew = ex === ui.idea;
  if (!change((d) => recordSet(isNew ? { ...d, exercises: [...d.exercises, ex] } : d, set, uid()))) return;
  if (isNew) ui.idea = null;
  refresh();
  hero?.play('attack');
  toast(`${record && isBetter(set, record) ? `Новый рекорд: ${setText(set)}` : 'Подход записан'}, ${gainText(before)}${setShares(data).get(set.id) < 1 ? '. Слишком быстро после прошлого, поэтому опыта меньше' : ''}`);
}

function saveSet(form) {
  const values = readSet(form), { id } = form.dataset;
  if (!values) return;
  const [kind, muscle, ...name] = form.elements.exercise.value.split('|');
  const created = kind === 'new' ? { id: uid(), name: name.join('|'), muscle, record: null, comfort: null } : null;
  const exerciseId = created?.id ?? form.elements.exercise.value, moved = exerciseId !== form.dataset.exercise;
  const together = moved && Boolean(form.elements.together?.checked);
  const target = created ?? findExercise(exerciseId);
  if (!changeWithUndo((d) => editSet(created ? { ...d, exercises: [...d.exercises, created] } : d, id, { ...values, exerciseId }, together),
    moved ? `Перенесено в «${target.name}»` : 'Подход исправлен')) return;
  stack.pop();
  // Записывал не туда: после переноса сразу открываем правильное упражнение.
  const under = stack.at(-1);
  if (together && under?.type === 'exercise') { under.id = exerciseId; if (ui.muscle) ui.muscle = target.muscle; }
  refresh(); flushToast();
}

/** «+10 опыта. Грудь: уровень 5» */
function gainText(before) {
  const { xp, levels, achievements, trophy, comeback } = rewards(before, computeGame(data, ui.today));
  return [`+${xpText(xp)} опыта`, trophy && `${trophy.name}: победа!`, comeback && 'Возвращение засчитано', ...levels.map((l) => `${l.name}: уровень ${l.to}`),
    ...achievements.map((a) => `Достижение «${a.name}»`)].filter(Boolean).join('. ');
}

function saveActivity(form) {
  const fail = (text) => { form.querySelector('.error').textContent = text; };
  const { type, minutes, date } = Object.fromEntries(new FormData(form));
  const amount = parseNumber(minutes);
  if (!validMinutes(amount)) return fail('Впиши минуты целым числом от 1 до 600');
  if (!date || date > ui.today) return fail('Выбери сегодняшний или прошедший день');
  const before = computeGame(data, ui.today);
  if (!change((d) => ({ activities: [...d.activities, { id: uid(), type, date, minutes: amount }] }))) return fail(SAVE_ERROR);
  closeSheet(); render();
  toast(`Занятие записано, ${gainText(before)}`);
}

function saveExercise(form) {
  const fail = (text) => { form.querySelector('.error').textContent = text; };
  const value = (n) => form.elements[n].value.trim();
  const name = value('name').slice(0, 60), muscle = value('muscle'), { id } = form.dataset;
  if (!name) return fail('Впиши название упражнения');
  const optional = (n) => (value(n) === '' ? null : parseNumber(value(n)) ?? NaN);
  const weight = optional('weight'), comfort = optional('comfort');
  const reps = optional('reps') ?? 1;
  if (weight !== null && !validWeight(weight)) return fail('Рекорд должен быть числом от 0 до 1000');
  if (!validReps(reps)) return fail('Повторы должны быть целым числом от 1');
  if (weight === null && value('reps')) return fail('Впиши вес рекорда. Для упражнения без веса поставь 0');
  if (comfort !== null && !validWeight(comfort)) return fail('Комфортный вес должен быть числом от 0 до 1000');
  const fields = { name, muscle, record: weight === null ? null : { weight, reps }, comfort: comfort || null };
  const moved = findExercise(id).muscle !== muscle;
  if (!changeWithUndo((d) => ({ exercises: d.exercises.map((e) => (e.id === id ? { ...e, ...fields } : e)) }),
    moved ? `«${name}» теперь в группе «${muscleName(muscle)}»` : 'Упражнение сохранено')) return fail(SAVE_ERROR);
  if (moved && ui.muscle) ui.muscle = muscle;
  stack.pop();
  refresh(); flushToast();
}

document.querySelector('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    const next = normalizeData(raw, muscleIds);
    const skipped = skippedCount(raw, next);
    const lost = [
      [skipped.exercises, 'упражнение', 'упражнения', 'упражнений'], [skipped.sets, 'подход', 'подхода', 'подходов'],
      [skipped.marks, 'отметка дня', 'отметки дней', 'отметок дней'], [skipped.plan, 'запись плана', 'записи плана', 'записей плана'],
      [skipped.workouts, 'тренировка', 'тренировки', 'тренировок'], [skipped.activities, 'занятие', 'занятия', 'занятий'],
    ].filter(([n]) => n > 0).map((args) => plural(...args)).join(', ');
    if (!confirm(`Заменить текущие записи копией? В ней: ${plural(next.exercises.length, 'упражнение', 'упражнения', 'упражнений')}, ${setsText(next.sets.length)}.${lost ? ` Не загрузятся, потому что повреждены или не подходят: ${lost}.` : ''}`)) return;
    if (change((d) => ({ ...next, hero: next.hero ?? d.hero }))) { render(); toast('Копия загружена'); }
  } catch { toast('Не получилось: это не резервная копия приложения'); }
});

function refreshToday() {
  const today = dateKey();
  if (today === ui.today) return false;
  ui.today = today;
  return true;
}
// Другая вкладка сохранила записи: показываем их и здесь.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  store.refresh();
  data = store.data;
  render();
});
/** Тренировку забыли завершить: закрываем её временем последнего подхода. */
function tidyForgotten() {
  const old = activeWorkout(data);
  if (!old || closeForgotten(data, Date.now()) === data) return false;
  if (!change((d) => closeForgotten(d, Date.now()))) return false;
  const done = data.workouts.find((w) => w.id === old.id);
  if (done) toast(`Прошлая тренировка завершена по последнему подходу: ${duration(done.end - done.start)}`);
  return true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const changed = [refreshToday(), tidyForgotten()];
  if (changed.includes(true)) render(); else tick();
});
// История открыта в полночь: отметка «сегодня» относилась бы ко вчерашнему дню.
setInterval(() => { if (ui.tab === 'history' && refreshToday()) render(); }, 30000);

tidyForgotten();
render();
setInterval(tick, 1000);
navigator.storage?.persist?.();
onBackButton(() => {
  if (sheet.open) back();
  else if (ui.choosing) { if (!data.hero) return false; actions['choose-cancel'](); }
  else if (ui.tab !== 'hero') actions.tab('hero');
  else if (ui.muscle) selectMuscle(null);
  else return false;
  return true;
});
// В приложении файлы и так лежат на телефоне, а кэш подсовывал бы прошлую версию.
if (!isApp && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
