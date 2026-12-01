import type { StrengthEquipment, StrengthExercise, StrengthExperience, StrengthSession } from '@cycling-coach/shared';
import { exerciseById, STRENGTH_EXERCISES, type StrengthExerciseInfo } from './exercises';

const EQUIPMENT_RANK: Record<StrengthEquipment, number> = { bodyweight: 0, home: 1, gym: 2 };

/**
 * The catalog exercises an athlete can do. With no equipment set, every exercise (the coach asks or
 * goes by what they said); someone new to lifting doesn't get the `experienced` ones.
 */
export function exercisesFor(equipment: StrengthEquipment | undefined, experience: StrengthExperience | undefined): StrengthExerciseInfo[] {
  return STRENGTH_EXERCISES.filter(
    (e) => (equipment === undefined || EQUIPMENT_RANK[e.equipment] <= EQUIPMENT_RANK[equipment]) && (experience !== 'new' || e.level !== 'experienced'),
  );
}

/** The catalog ids nearest an unknown one, for the coach's error: shared words first, then shared letters. */
export function closestExerciseIds(id: string, n = 3): string[] {
  const words = new Set(id.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const scored = STRENGTH_EXERCISES.map((e) => {
    const shared = e.id.split('-').filter((w) => words.has(w)).length;
    const letters = [...new Set(id.toLowerCase())].filter((c) => e.id.includes(c)).length / Math.max(1, new Set(e.id).size);
    return { id: e.id, score: shared * 10 + letters };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, n).map((s) => s.id);
}

export type ResolveStrength = { ok: true; session: StrengthSession } | { ok: false; unknownIds: string[] };

/**
 * A session as it's stored: every catalog exercise named from the catalog, so the calendar and
 * intervals.icu read without a lookup. An id the catalog doesn't have fails the whole session.
 * A custom exercise (no id) keeps the coach's name and how-to.
 */
export function resolveStrength(session: StrengthSession): ResolveStrength {
  const unknownIds = session.exercises.flatMap((e) => (e.exerciseId && !exerciseById(e.exerciseId) ? [e.exerciseId] : []));
  if (unknownIds.length) return { ok: false, unknownIds };
  return {
    ok: true,
    session: {
      ...session,
      exercises: session.exercises.map((e) => {
        const info = e.exerciseId ? exerciseById(e.exerciseId) : undefined;
        if (!info) return e;
        // A catalog exercise's how-to is the app's: drop any the coach sent along.
        const { howTo: _howTo, ...rest } = e;
        return { ...rest, name: info.name };
      }),
    },
  };
}

/** An exercise's name: the catalog's, else its own. */
export function exerciseName(e: Pick<StrengthExercise, 'exerciseId' | 'name'>): string {
  return (e.exerciseId ? exerciseById(e.exerciseId)?.name : undefined) ?? e.name ?? e.exerciseId ?? 'Exercise';
}

/** "3 × 8/leg · RPE 7 · rest 90 s". */
export function describeDose(e: Pick<StrengthExercise, 'sets' | 'reps' | 'load' | 'restSec'>): string {
  const rest = e.restSec ? `rest ${e.restSec >= 60 && e.restSec % 60 === 0 ? `${e.restSec / 60} min` : `${e.restSec} s`}` : '';
  return [`${e.sets} × ${e.reps}`, e.load, rest].filter(Boolean).join(' · ');
}

/** "Goblet squat 3 × 8 · RPE 7 · rest 90 s". */
export function describeExercise(e: StrengthExercise): string {
  return `${exerciseName(e)} ${describeDose(e)}`;
}

/** How to do it: the catalog's steps, or the coach's for a custom exercise. */
export function exerciseHowTo(e: Pick<StrengthExercise, 'exerciseId' | 'howTo'>): { steps: readonly string[]; cues: readonly string[]; fromCoach: boolean } {
  const info = e.exerciseId ? exerciseById(e.exerciseId) : undefined;
  if (info) return { steps: info.howTo, cues: info.cues, fromCoach: false };
  return { steps: e.howTo ?? [], cues: [], fromCoach: true };
}

/**
 * A session as plain text, for the intervals.icu event (and so a watch): the focus, then one line per
 * exercise with its first cue. The full how-to stays in the app.
 */
export function describeStrengthSession(s: StrengthSession): string {
  const lines = s.exercises.map((e, i) => {
    const cue = e.exerciseId ? exerciseById(e.exerciseId)?.cues[0] : undefined;
    return `${i + 1}. ${describeExercise(e)}${e.note ? ` (${e.note})` : ''}${cue ? `\n   ${cue}` : ''}`;
  });
  return [s.focus, ...lines].filter(Boolean).join('\n');
}

/**
 * The compact form the coach reads in its calendar, so it can progress from the last session:
 * `goblet-squat 3×8 RPE 7; dead-bug 3×10/side`. Custom exercises go by name, quoted.
 */
export function strengthSummary(s: StrengthSession): string {
  return s.exercises.map((e) => `${e.exerciseId ?? `"${e.name ?? 'custom'}"`} ${e.sets}×${e.reps}${e.load ? ` ${e.load}` : ''}`).join('; ');
}

/** Roughly 5 METs: kcal ≈ 5 × kg × hours. About 6 kcal a minute when there's no weight. */
export function strengthSessionKcal(minutes: number, weightKg?: number): number {
  return Math.round(weightKg ? 5 * weightKg * (minutes / 60) : minutes * 6);
}
