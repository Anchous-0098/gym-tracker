// Тренировка: начинается первым подходом, итоги и время.
import { dateKey } from './logic.js';

/** Столько времени без подходов — и тренировка считается забытой. */
export const FORGOTTEN_MS = 4 * 60 * 60 * 1000;

export const activeWorkout = (data) => data.workouts.find((w) => !w.end);
export const setsOfWorkout = (data, id) =>
  data.sets.filter((s) => s.workoutId === id).sort((a, b) => a.ts - b.ts);

/** Тренировка целиком относится ко дню начала, даже если закончилась после полуночи. */
export const workoutDay = (workout) => dateKey(new Date(workout.start));

/** Группы мышц тренировки по её подходам: после переноса подходов остаются верными. */
export const workoutMuscles = (data, id) => {
  const muscle = new Map(data.exercises.map((e) => [e.id, e.muscle]));
  return [...new Set(setsOfWorkout(data, id).map((s) => muscle.get(s.exerciseId)))];
};

/** Записывает подход. Первый подход сам начинает тренировку, её номер — newId. */
export function recordSet(data, set, newId) {
  const live = activeWorkout(data), workout = live ?? { id: newId, start: set.ts, end: null, muscles: [] };
  return {
    ...data,
    workouts: live ? data.workouts : [...data.workouts, workout],
    sets: [...data.sets, { ...set, date: workoutDay(workout), workoutId: workout.id }],
  };
}

/** Удаляет подход. Если в идущей тренировке других не было, убирает и её. */
export function removeSet(data, id) {
  const sets = data.sets.filter((s) => s.id !== id), live = activeWorkout(data);
  const empty = live && !sets.some((s) => s.workoutId === live.id);
  return { ...data, sets, workouts: empty ? data.workouts.filter((w) => w !== live) : data.workouts };
}

/** Завершает тренировку. Без подходов сохранять нечего, такая запись удаляется. */
export function finishWorkout(data, id, end) {
  const last = setsOfWorkout(data, id).at(-1);
  if (!last) return { ...data, workouts: data.workouts.filter((w) => w.id !== id) };
  return {
    ...data,
    workouts: data.workouts.map((w) => (w.id === id
      ? { ...w, end: Math.max(end, last.ts, w.start), muscles: workoutMuscles(data, id) } : w)),
  };
}

/** Закрывает забытую тренировку временем последнего подхода. Если закрывать нечего, вернёт те же данные. */
export function closeForgotten(data, now) {
  const workout = activeWorkout(data);
  if (!workout) return data;
  const last = setsOfWorkout(data, workout.id).at(-1)?.ts ?? workout.start;
  return now - last < FORGOTTEN_MS ? data : finishWorkout(data, workout.id, last);
}

export const deleteWorkout = (data, id) => ({
  ...data,
  workouts: data.workouts.filter((w) => w.id !== id),
  sets: data.sets.filter((s) => s.workoutId !== id),
});

export const totals = (sets) => ({
  count: sets.length,
  volume: Math.round(sets.reduce((sum, s) => sum + s.weight * s.reps, 0)),
});

const pad = (n) => String(n).padStart(2, '0');

/** Часы на экране: 07:05, после часа 1:02:09. */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** Итоговое время: «57 мин», «1 ч 12 мин». */
export function duration(ms) {
  const total = Math.round(ms / 60000);
  if (total < 1) return 'меньше минуты';
  const h = Math.floor(total / 60), m = total % 60;
  return [h && `${h} ч`, m && `${m} мин`].filter(Boolean).join(' ');
}
