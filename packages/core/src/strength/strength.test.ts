import { strengthEquipment, type Activity } from '@cycling-coach/shared';
import { describe, expect, it } from 'vitest';
import { plannedSessionKcal } from '../food/budget';
import { matchActivities, type MatchableActivity, type MatchableEvent } from '../match';
import { canAddRide } from '../rides';
import { exerciseById, STRENGTH_EXERCISES, strengthPatterns } from './exercises';
import {
  closestExerciseIds,
  describeDose,
  describeExercise,
  describeStrengthSession,
  exerciseHowTo,
  exercisesFor,
  resolveStrength,
  strengthSessionKcal,
  strengthSummary,
} from './session';

describe('the exercise catalog (DECISIONS #119)', () => {
  it('has unique, kebab-case ids', () => {
    const ids = STRENGTH_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('gives every exercise a how-to, cues and valid fields', () => {
    for (const e of STRENGTH_EXERCISES) {
      expect(e.howTo.length, e.id).toBeGreaterThanOrEqual(3);
      expect(e.howTo.length, e.id).toBeLessThanOrEqual(5);
      expect(e.cues.length, e.id).toBeGreaterThanOrEqual(2);
      expect(strengthPatterns, e.id).toContain(e.pattern);
      expect(strengthEquipment, e.id).toContain(e.equipment);
      // A line in the coach's list: keep it short.
      expect(e.targets.length, e.id).toBeLessThanOrEqual(90);
    }
  });

  it('covers every pattern with something bodyweight', () => {
    for (const p of strengthPatterns) expect(exercisesFor('bodyweight', undefined).some((e) => e.pattern === p), p).toBe(true);
  });
});

describe('exercisesFor', () => {
  it('lets more equipment do more, and keeps power work from someone new', () => {
    const body = exercisesFor('bodyweight', 'experienced');
    const home = exercisesFor('home', 'experienced');
    const gym = exercisesFor('gym', 'experienced');
    expect(body.every((e) => e.equipment === 'bodyweight')).toBe(true);
    expect(home.length).toBeGreaterThan(body.length);
    expect(gym.length).toBe(STRENGTH_EXERCISES.length);
    expect(exercisesFor('gym', 'new').some((e) => e.level === 'experienced')).toBe(false);
    expect(exercisesFor(undefined, undefined).length).toBe(STRENGTH_EXERCISES.length);
  });
});

describe('resolveStrength', () => {
  it('names catalog exercises from the catalog and drops any how-to sent with them', () => {
    const r = resolveStrength({ exercises: [{ exerciseId: 'goblet-squat', name: 'Squats', sets: 3, reps: '8', howTo: ['made up'] }] });
    expect(r).toEqual({ ok: true, session: { exercises: [{ exerciseId: 'goblet-squat', name: 'Goblet squat', sets: 3, reps: '8' }] } });
  });

  it('keeps a custom exercise as written', () => {
    const custom = { name: 'Towel row', sets: 2, reps: '10', howTo: ['Loop a towel round a post', 'Pull'] };
    expect(resolveStrength({ exercises: [custom] })).toEqual({ ok: true, session: { exercises: [custom] } });
  });

  it('fails on an id the catalog does not have, and suggests near ones', () => {
    expect(resolveStrength({ exercises: [{ exerciseId: 'bulgarian-squat', sets: 3, reps: '8' }] })).toEqual({ ok: false, unknownIds: ['bulgarian-squat'] });
    expect(closestExerciseIds('bulgarian-squat')).toContain('bulgarian-split-squat');
  });
});

describe('describing a session', () => {
  const session = {
    focus: 'Lower body + core',
    exercises: [
      { exerciseId: 'goblet-squat', sets: 3, reps: '8', load: 'RPE 7', restSec: 90 },
      { exerciseId: 'dead-bug', sets: 2, reps: '10/side', restSec: 120 },
      { name: 'Towel row', sets: 2, reps: '12', howTo: ['Loop a towel', 'Pull'] },
    ],
  };

  it('reads each exercise as name and dose', () => {
    expect(describeDose(session.exercises[0]!)).toBe('3 × 8 · RPE 7 · rest 90 s');
    expect(describeDose(session.exercises[1]!)).toBe('2 × 10/side · rest 2 min');
    expect(describeExercise(session.exercises[0]!)).toBe('Goblet squat 3 × 8 · RPE 7 · rest 90 s');
  });

  it('writes plain text for intervals.icu, with a cue under each catalog exercise', () => {
    const text = describeStrengthSession(session);
    expect(text.split('\n')[0]).toBe('Lower body + core');
    expect(text).toContain('1. Goblet squat 3 × 8 · RPE 7 · rest 90 s\n   Knee');
    expect(text).toContain('3. Towel row 2 × 12');
  });

  it('gives the coach a compact line it can progress from', () => {
    expect(strengthSummary(session)).toBe('goblet-squat 3×8 RPE 7; dead-bug 2×10/side; "Towel row" 2×12');
  });

  it('takes the how-to from the catalog, or from the coach for a custom exercise', () => {
    expect(exerciseHowTo(session.exercises[0]!)).toMatchObject({ fromCoach: false, steps: exerciseById('goblet-squat')!.howTo });
    expect(exerciseHowTo(session.exercises[2]!)).toEqual({ fromCoach: true, steps: ['Loop a towel', 'Pull'], cues: [] });
  });
});

describe('strength energy', () => {
  it('estimates from minutes and weight, about 5 METs', () => {
    expect(strengthSessionKcal(30, 80)).toBe(200);
    expect(strengthSessionKcal(30)).toBe(180);
    expect(plannedSessionKcal({ type: 'strength', durationMin: 45 }, 300, 80)).toBe(300);
  });
});

describe('matching strength sessions (DECISIONS #119)', () => {
  const act = (id: string, sportType: string, min: number, extra: Partial<MatchableActivity> = {}): MatchableActivity => ({
    id,
    startLocal: '2026-11-10T18:00:00',
    name: id,
    sportType,
    movingSec: min * 60,
    ...extra,
  });
  const strength: MatchableEvent = { id: 's1', date: '2026-11-10', type: 'strength', kind: 'strength', status: 'planned', durationMin: 30 };
  const ride: MatchableEvent = { id: 'r1', date: '2026-11-10', type: 'endurance', kind: 'ride', status: 'planned', durationMin: 60 };

  it('pairs a strength session with a strength activity, and a ride with a ride', () => {
    const pairs = matchActivities([strength, ride], [act('gym', 'WeightTraining', 35), act('spin', 'VirtualRide', 62)], '2026-11-11');
    expect(pairs).toEqual(expect.arrayContaining([{ eventId: 's1', activityId: 'gym' }, { eventId: 'r1', activityId: 'spin' }]));
    expect(pairs).toHaveLength(2);
  });

  it('never ticks a ride off with a gym session, or strength with a ride', () => {
    expect(matchActivities([ride], [act('gym', 'WeightTraining', 60)], '2026-11-11')).toEqual([]);
    expect(matchActivities([strength], [act('spin', 'VirtualRide', 30)], '2026-11-11')).toEqual([]);
  });

  it("takes intervals.icu's pairing only when the sports fit", () => {
    const linked = { ...strength, intervalsEventId: 77 };
    expect(matchActivities([linked], [act('gym', 'WeightTraining', 20, { pairedEventId: 77 })], '2026-11-11')).toEqual([{ eventId: 's1', activityId: 'gym' }]);
    expect(matchActivities([linked], [act('spin', 'Ride', 20, { pairedEventId: 77 })], '2026-11-11')).toEqual([]);
  });
});

describe('canAddRide for strength', () => {
  const activity = (type: string): Pick<Activity, 'id' | 'startLocal' | 'type'> => ({ id: type, startLocal: '2026-11-10T07:00:00', type });
  const session = { date: '2026-11-10', status: 'missed' as const, kind: 'strength' as const };

  it('takes a strength activity, not a ride', () => {
    expect(canAddRide(session, activity('WeightTraining'))).toEqual({ ok: true });
    expect(canAddRide(session, activity('Ride')).ok).toBe(false);
    expect(canAddRide({ ...session, kind: 'ride' }, activity('WeightTraining')).ok).toBe(false);
  });
});
