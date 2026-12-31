// Игра: опыт, уровни, откат после перерыва и достижения.
// Ничего своего не хранит: всё считается из записанных подходов и занятий.
import { isBetter, planFor, weekday } from './logic.js';
import { MUSCLES } from './body.js';
import { setsOfWorkout } from './workout.js';

/** НАСТРОЙ ПОД СЕБЯ: весь баланс игры здесь. */
export const RULES = {
  set: { easy: 10, medium: 10, hard: 15, failure: 15 }, // опыт за подход
  fullSets: 10, // столько подходов на мышцу за день идут полностью, остальные за половину
  record: 50, // побил рекорд прошлых дней, не чаще раза в день на упражнение
  plan: 30, // тренировка в день по плану
  setMinutes: 1.5, // подход с отдыхом занимает хотя бы столько: записанное быстрее даёт меньше опыта
  planMinutes: 20, // бонус за план только за тренировку не короче
  activity: { cardio: 2, team: 1, home: 0.5 }, // опыт за минуту
  activityMinutes: 120, // больше минут одного занятия за день не засчитывается
  // Сила держится около 3 недель, затем уходит примерно 14,5% за 7 недель (McMaster и др., 2013).
  strength: { after: 21, perDay: 0.005 },
  // Выносливость начинает падать через 2–4 недели (Mujika и Padilla, 2001). 2% в день — игровое округление.
  endurance: { after: 14, perDay: 0.02 },
  keep: 0.5, // ниже этой доли лучшего результата откат не опускает
  memory: 2, // потерянное возвращается вдвое быстрее: 10 недель перерыва, 5 недель возврата (Halonen и др., 2024)
  levelStep: { track: 25, hero: 100 }, // чем больше, тем труднее уровни
};

const RANKS = [['S', 30], ['A', 20], ['B', 15], ['C', 10], ['D', 5], ['E', 1]];
const LEGS = ['quads', 'hamstrings', 'glutes', 'calves'];

const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const weekNumber = (day) => Math.floor((day + 3) / 7); // недели с понедельника

/** До уровня L нужно step × L × (L − 1) опыта: каждый следующий дороже. */
export function levelOf(xp, step) {
  const need = (level) => step * level * (level - 1);
  let level = 1;
  while (need(level + 1) <= xp) level++;
  return {
    level, rank: RANKS.find(([, from]) => level >= from)[0],
    left: need(level + 1) - xp, progress: (xp - need(level)) / (need(level + 1) - need(level)),
  };
}

/** Опыт с учётом перерыва: сначала держится, потом понемногу уходит. */
function faded(track, day, rule) {
  const over = track.last === null ? 0 : day - track.last - rule.after;
  if (over <= 0) return track.xp;
  return Math.max(Math.min(track.xp, track.peak * RULES.keep), track.xp * (1 - rule.perDay * over));
}

function gain(track, amount, day, rule) {
  const xp = faded(track, day, rule);
  const back = Math.min(amount, (track.peak - xp) / RULES.memory); // часть, которая идёт на возврат потерянного
  track.xp = xp + back * RULES.memory + (amount - back);
  track.peak = Math.max(track.peak, track.xp);
  track.last = day;
}

function view(track, day, rule) {
  const xp = faded(track, day, rule);
  return {
    xp, ...levelOf(xp, RULES.levelStep.track),
    lost: track.peak ? 1 - xp / track.peak : 0,
    idle: track.last === null ? null : Math.max(0, day - track.last),
    safe: track.last === null ? null : track.last + rule.after - day, // дней до отката, меньше нуля — уже идёт
  };
}

function byDate(data) {
  const days = new Map();
  const at = (key) => days.get(key) ?? days.set(key, { sets: [], activities: [], marked: false }).get(key);
  for (const s of data.sets) at(s.date).sets.push(s);
  for (const a of data.activities) at(a.date).activities.push(a);
  for (const [key, mark] of Object.entries(data.marks)) if (mark === 'done') at(key).marked = true;
  return [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** Минуты от начала тренировки до последнего подхода: простой после него не считается. */
const minutesOf = (workout, sets) => (sets.length ? (sets.at(-1).ts - workout.start) / 60000 : 0);

/**
 * Защита от накрутки: какую долю опыта даёт каждый подход, от 0 до 1.
 * Время тренировки копит «запас»: один подход сразу и ещё по одному за каждые setMinutes.
 * Поэтому записать три сделанных подхода разом можно, а десять за минуту — нет.
 * Подходы без тренировки (из старых версий) считаются полностью: времени по ним нет.
 */
export function setShares(data) {
  const shares = new Map();
  for (const w of data.workouts) {
    let used = 0;
    for (const s of setsOfWorkout(data, w.id)) {
      const share = Math.min(1, Math.max(0, 1 + (s.ts - w.start) / 60000 / RULES.setMinutes - used));
      shares.set(s.id, share);
      used += share;
    }
  }
  return shares;
}

export function computeGame(data, today) {
  const now = dayNumber(today);
  const muscleOf = new Map(data.exercises.map((e) => [e.id, e.muscle]));
  const track = () => ({ xp: 0, peak: 0, last: null });
  const muscles = Object.fromEntries(MUSCLES.map((m) => [m.id, track()]));
  const endurance = track();
  const best = new Map(data.exercises.filter((e) => e.record).map((e) => [e.id, e.record]));
  const lastTrained = new Map(), weeks = new Set(), shares = setShares(data);
  const long = new Set(data.workouts.filter((w) => minutesOf(w, setsOfWorkout(data, w.id)) >= RULES.planMinutes).map((w) => w.id));
  let bonus = 0, records = 0, volume = 0, maxWeight = 0, legDays = 0, together = 0, breathing = 0;
  let previous = null, longestGap = 0;

  for (const [key, { sets, activities, marked }] of byDate(data)) {
    const day = dayNumber(key);
    const count = {}, dayBest = new Map(), recordToday = new Set();
    for (const s of sets.sort((a, b) => a.ts - b.ts)) {
      const muscle = muscleOf.get(s.exerciseId), id = s.exerciseId;
      count[muscle] = (count[muscle] ?? 0) + 1;
      let xp = RULES.set[s.effort] / (count[muscle] > RULES.fullSets ? 2 : 1);
      if (best.has(id) && !recordToday.has(id) && isBetter(s, best.get(id))) {
        xp += RULES.record; records++; recordToday.add(id);
      }
      gain(muscles[muscle], xp * (shares.get(s.id) ?? 1), day, RULES.strength);
      if (isBetter(s, dayBest.get(id))) dayBest.set(id, s);
      volume += s.weight * s.reps;
      maxWeight = Math.max(maxWeight, s.weight);
      lastTrained.set(muscle, day);
    }
    for (const [id, s] of dayBest) if (isBetter(s, best.get(id))) best.set(id, s);
    if (sets.some((s) => !s.workoutId || long.has(s.workoutId)) && planFor(data.plan, key).includes(weekday(key))) bonus += RULES.plan;
    if (LEGS.some((m) => count[m])) legDays++;
    together = Math.max(together, [...lastTrained.values()].filter((d) => day - d < 30).length);

    const minutes = { cardio: 0, team: 0, home: 0 };
    for (const a of activities) minutes[a.type] += a.minutes;
    const earned = (type) => Math.min(minutes[type], RULES.activityMinutes) * RULES.activity[type];
    const breath = earned('cardio') + earned('team');
    if (breath) gain(endurance, breath, day, RULES.endurance);
    bonus += earned('home');
    breathing += minutes.cardio + minutes.team;

    if (!sets.length && !marked && !breath) continue; // растяжка не считается тренировкой
    weeks.add(weekNumber(day));
    if (previous !== null) longestGap = Math.max(longestGap, day - previous);
    previous = day;
  }

  const total = [...Object.values(muscles).map((t) => faded(t, now, RULES.strength)), faded(endurance, now, RULES.endurance), bonus]
    .reduce((a, b) => a + b, 0);
  const streak = currentStreak(weeks, weekNumber(now));
  return {
    hero: { xp: total, ...levelOf(total, RULES.levelStep.hero) },
    muscles: Object.fromEntries(Object.entries(muscles).map(([id, t]) => [id, view(t, now, RULES.strength)])),
    endurance: view(endurance, now, RULES.endurance),
    streak,
    achievements: achievements({
      sets: data.sets.length, maxWeight, tons: volume / 1000, legDays, together, records, breathing,
      weeks: longestStreak(weeks), comeback: longestGap > RULES.strength.after ? 1 : 0,
    }),
  };
}

/** Недель подряд с тренировками. Текущая неделя без тренировки серию ещё не прерывает. */
function currentStreak(weeks, current) {
  let week = weeks.has(current) ? current : current - 1, n = 0;
  while (weeks.has(week)) { n++; week--; }
  return n;
}

function longestStreak(weeks) {
  let best = 0, run = 0, previous = null;
  for (const week of [...weeks].sort((a, b) => a - b)) {
    run = week - 1 === previous ? run + 1 : 1;
    best = Math.max(best, run); previous = week;
  }
  return best;
}

const achievements = (s) => [
  ['first', 'Первый шаг', 'Запиши первый подход', s.sets, 1],
  ['sets', 'Сотня', '100 подходов', s.sets, 100],
  ['thousand', 'Тысячник', '1000 подходов', s.sets, 1000],
  ['club', 'Клуб 100', 'Подход с весом 100 кг', s.maxWeight, 100],
  ['elephant', 'Слон', 'Подними 5 тонн за всё время', s.tons, 5],
  ['plane', 'Самолёт', 'Подними 41 тонну, вес пустого Боинга 737', s.tons, 41],
  ['legs', 'День ног существует', '10 дней с тренировкой ног', s.legDays, 10],
  ['whole', 'Без слабых мест', `Все ${MUSCLES.length} групп мышц за 30 дней`, s.together, MUSCLES.length],
  ['records', 'Рекордсмен', 'Побей 10 рекордов', s.records, 10],
  ['month', 'Железный месяц', 'Тренируйся 4 недели подряд', s.weeks, 4],
  ['halfyear', 'Полгода в деле', 'Тренируйся 26 недель подряд', s.weeks, 26],
  ['breath', 'Второе дыхание', '300 минут кардио и командных игр', s.breathing, 300],
  ['comeback', 'Возвращение', 'Вернись после перерыва больше 3 недель', s.comeback, 1],
].map(([id, name, text, value, goal]) => ({ id, name, text, value: Math.min(value, goal), goal, done: value >= goal }));

/** Что изменилось между двумя состояниями: опыт, новые уровни и достижения. */
export function rewards(before, after) {
  const pairs = [
    ['Герой', before.hero, after.hero],
    ...MUSCLES.map((m) => [m.name, before.muscles[m.id], after.muscles[m.id]]),
    ['Выносливость', before.endurance, after.endurance],
  ];
  return {
    xp: Math.round(after.hero.xp - before.hero.xp),
    levels: pairs.filter(([, a, b]) => b.level > a.level)
      .map(([name, a, b]) => ({ name, from: a.level, to: b.level, rank: b.rank === a.rank ? null : b.rank })),
    achievements: after.achievements.filter((a, i) => a.done && !before.achievements[i].done),
  };
}
