// Игра: опыт, уровни, откат после перерыва, заряд мышц, босс недели и достижения.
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
  planMinutes: 20, // бонусы за план и возвращение только за тренировку не короче
  comeback: 30, // первая тренировка после пропуска: награда за возвращение сработала лучше всех (PubMed 34880497)
  activity: { cardio: 2, team: 1, home: 0.5 }, // опыт за минуту
  activityMinutes: 120, // больше минут одного занятия за день не засчитывается
  // Сила держится около 3 недель, затем уходит примерно 14,5% за 7 недель (McMaster и др., 2013).
  strength: { after: 21, perDay: 0.005 },
  // Выносливость начинает падать через 2–4 недели (Mujika и Padilla, 2001). 2% в день — игровое округление.
  endurance: { after: 14, perDay: 0.02 },
  keep: 0.5, // ниже этой доли лучшего результата откат не опускает
  memory: 2, // потерянное возвращается вдвое быстрее: 10 недель перерыва, 5 недель возврата (Halonen и др., 2024)
  // Заряд мышцы: каждый подход добавляет часы восстановления, 8 средних — сутки, 6 до отказа — двое суток.
  // Отказ затягивает восстановление на 24–48 часов (PubMed 28965198), большой объём — до 72 (28447186).
  // Часы за один подход — игровое округление. Опыт уменьшается только с даты since: прежний не тронут.
  charge: { hours: { easy: 2, medium: 3, hard: 4, failure: 8 }, full: 72, weakest: 0.5, since: '2027-01-04' },
  // Здоровье босса — доля share от обычного опыта за неделю: среднее по последним неделям с тренировками.
  boss: { since: '2026-12-28', weeks: 4, share: 0.85, least: 150, reward: 100 },
  levelStep: { track: 25, hero: 100 }, // чем больше, тем труднее уровни
};

/** Боссы идут по порядку: следующий приходит после победы. color — ткань, которую открывает победа. */
export const BOSSES = [
  ['🐗', 'Кабан Лежебока', 'Улёгся поперёк дороги в зал и не пускает.', 'Вишнёвый', '#8c1f4b'],
  ['🐺', 'Волк Завтра', 'Каждую ночь воет одно и то же: начнёшь завтра.', 'Стальной', '#5d6f86'],
  ['🦂', 'Скорпион Крепатура', 'Жалит туда, где вчера было тяжело.', 'Янтарный', '#b5651d'],
  ['🧟', 'Зомби Недосып', 'Лёг в три, встал в шесть и так и не проснулся.', 'Болотный', '#4f7a3a'],
  ['🐻', 'Медведь Диван', 'Обнимает так, что вставать уже не хочется.', 'Бурый', '#6b3f26'],
  ['🕷️', 'Паучиха Отговорка', 'Плетёт причины быстрее, чем ты шнуруешь кроссовки.', 'Чёрный', '#2b2b33'],
  ['🧌', 'Тролль Советчик', 'В зале не был три года, но знает, как надо.', 'Морской', '#1f7a6d'],
  ['🐍', 'Змей Читинг', 'Шепчет: допиши ещё два подхода, никто не видел.', 'Лаймовый', '#7f9a1e'],
  ['🦍', 'Король Зеркала', 'Занял стойку и фотографируется.', 'Золотой', '#b08a2e'],
  ['🥶', 'Великан Плато', 'Веса не растут? Это он их приморозил.', 'Ледяной', '#3f8fc4'],
  ['👻', 'Призрак Абонемента', 'Купил на год, пришёл один раз.', 'Белый', '#b9bccb'],
  ['🐉', 'Дракон Перетрен', 'Сжигает тех, кто не умеет отдыхать.', 'Алый', '#c0261f'],
].map(([face, name, story, dye, color]) => ({ face, name, story, dye, color }));

const RANKS = [['S', 30], ['A', 20], ['B', 15], ['C', 10], ['D', 5], ['E', 1]];
const LEGS = ['quads', 'hamstrings', 'glutes', 'calves'];

const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const keyOf = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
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

/**
 * Заряд мышц. starts — заряд от 0 до 1, с которым мышца вошла в день каждого подхода;
 * at(мышца) — часы до полного заряда сейчас и заряд, с которым считается опыт сегодня.
 */
export function chargeOf(data, today, time) {
  const { hours, full } = RULES.charge, state = new Map(), starts = new Map();
  const muscleOf = new Map(data.exercises.map((e) => [e.id, e.muscle]));
  const left = (t, ts) => (t ? Math.max(0, t.left - Math.max(0, ts - t.ts) / 36e5) : 0);
  for (const s of data.sets.toSorted((a, b) => a.ts - b.ts)) {
    const id = muscleOf.get(s.exerciseId), t = state.get(id), tired = left(t, s.ts);
    const start = t?.day === s.date ? t.start : 1 - tired / full;
    state.set(id, { left: Math.min(full, tired + hours[s.effort]), ts: s.ts, day: s.date, start });
    starts.set(s.id, start);
  }
  return {
    starts,
    at(id) {
      const t = state.get(id), tired = left(t, time), charge = 1 - tired / full;
      return { left: tired, charge, worth: worthOf(t?.day === today ? t.start : charge, today) };
    },
  };
}

/** Какую долю опыта даёт мышца с таким зарядом. */
const worthOf = (charge, date) =>
  (date < RULES.charge.since ? 1 : RULES.charge.weakest + (1 - RULES.charge.weakest) * charge);

/** Был ли пропуск между последней тренировкой и этим днём: ✕ в календаре или больше недели без зала. */
function missedBetween(data, trained, last, day) {
  if (last === null) return false;
  if (day - last > 7) return true;
  for (let d = last + 1; d < day; d++) {
    const key = keyOf(d), mark = data.marks[key];
    if (!trained.has(key) && (mark ? mark === 'missed' : planFor(data.plan, key).includes(weekday(key)))) return true;
  }
  return false;
}

export function computeGame(data, today, time = Date.now()) {
  const now = dayNumber(today), charge = chargeOf(data, today, time), trained = new Set(data.sets.map((s) => s.date));
  const muscleOf = new Map(data.exercises.map((e) => [e.id, e.muscle]));
  const track = () => ({ xp: 0, peak: 0, last: null });
  const muscles = Object.fromEntries(MUSCLES.map((m) => [m.id, track()]));
  const endurance = track();
  const best = new Map(data.exercises.filter((e) => e.record).map((e) => [e.id, e.record]));
  const lastTrained = new Map(), weeks = new Set(), shares = setShares(data);
  const long = new Set(data.workouts.filter((w) => minutesOf(w, setsOfWorkout(data, w.id)) >= RULES.planMinutes).map((w) => w.id));
  let bonus = 0, records = 0, volume = 0, maxWeight = 0, legDays = 0, together = 0, breathing = 0;
  let previous = null, longestGap = 0, lastGym = null, comebacks = 0;
  const hits = new Map(), trophies = []; // урон по неделям и победы над боссами
  const health = (week) => {
    const usual = Array.from({ length: RULES.boss.weeks }, (_, i) => hits.get(week - 1 - i)).filter(Boolean);
    const mean = usual.reduce((a, b) => a + b, 0) / (usual.length || 1);
    return Math.max(RULES.boss.least, Math.round((mean * RULES.boss.share) / 10) * 10);
  };

  for (const [key, { sets, activities, marked }] of byDate(data)) {
    const day = dayNumber(key);
    const count = {}, dayBest = new Map(), recordToday = new Set();
    let hit = 0; // весь опыт за день, он же урон боссу
    const extra = (amount) => { bonus += amount; hit += amount; };
    for (const s of sets.sort((a, b) => a.ts - b.ts)) {
      const muscle = muscleOf.get(s.exerciseId), id = s.exerciseId;
      count[muscle] = (count[muscle] ?? 0) + 1;
      let xp = RULES.set[s.effort] / (count[muscle] > RULES.fullSets ? 2 : 1);
      if (best.has(id) && !recordToday.has(id) && isBetter(s, best.get(id))) {
        xp += RULES.record; records++; recordToday.add(id);
      }
      xp *= (shares.get(s.id) ?? 1) * worthOf(charge.starts.get(s.id), key);
      gain(muscles[muscle], xp, day, RULES.strength);
      hit += xp;
      if (isBetter(s, dayBest.get(id))) dayBest.set(id, s);
      volume += s.weight * s.reps;
      maxWeight = Math.max(maxWeight, s.weight);
      lastTrained.set(muscle, day);
    }
    for (const [id, s] of dayBest) if (isBetter(s, best.get(id))) best.set(id, s);
    const real = sets.some((s) => !s.workoutId || long.has(s.workoutId));
    if (real && planFor(data.plan, key).includes(weekday(key))) extra(RULES.plan);
    if (real && missedBetween(data, trained, lastGym, day)) { extra(RULES.comeback); comebacks++; }
    if (real || marked) lastGym = day;
    if (LEGS.some((m) => count[m])) legDays++;
    together = Math.max(together, [...lastTrained.values()].filter((d) => day - d < 30).length);

    const minutes = { cardio: 0, team: 0, home: 0 };
    for (const a of activities) minutes[a.type] += a.minutes;
    const earned = (type) => Math.min(minutes[type], RULES.activityMinutes) * RULES.activity[type];
    const breath = earned('cardio') + earned('team');
    if (breath) gain(endurance, breath, day, RULES.endurance);
    hit += breath;
    extra(earned('home'));
    const week = weekNumber(day), damage = (hits.get(week) ?? 0) + hit;
    if (hit) hits.set(week, damage);
    if (key >= RULES.boss.since && trophies.at(-1)?.week !== week && damage >= health(week) - 1e-6) {
      trophies.push({ ...BOSSES[trophies.length % BOSSES.length], week, date: key });
      bonus += RULES.boss.reward;
    }
    breathing += minutes.cardio + minutes.team;

    if (!sets.length && !marked && !breath) continue; // растяжка не считается тренировкой
    weeks.add(weekNumber(day));
    if (previous !== null) longestGap = Math.max(longestGap, day - previous);
    previous = day;
  }

  const total = [...Object.values(muscles).map((t) => faded(t, now, RULES.strength)), faded(endurance, now, RULES.endurance), bonus]
    .reduce((a, b) => a + b, 0);
  const week = weekNumber(now), streak = currentStreak(weeks, week), won = trophies.at(-1)?.week === week;
  return {
    hero: { xp: total, ...levelOf(total, RULES.levelStep.hero) },
    muscles: Object.fromEntries(Object.entries(muscles).map(([id, t]) => [id, { ...view(t, now, RULES.strength), ...charge.at(id) }])),
    endurance: view(endurance, now, RULES.endurance),
    streak, trophies, comebacks,
    comeback: missedBetween(data, trained, lastGym, now), // сегодняшняя тренировка исправит пропуск
    boss: {
      ...(won ? trophies.at(-1) : BOSSES[trophies.length % BOSSES.length]),
      won, health: health(week), damage: hits.get(week) ?? 0, days: 7 - weekday(today),
    },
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

/** Что изменилось между двумя состояниями: опыт, новые уровни, достижения, победа и возвращение. */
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
    trophy: after.trophies.length > before.trophies.length ? after.trophies.at(-1) : null,
    comeback: after.comebacks > before.comebacks,
  };
}
