import { describe, expect, it } from 'vitest';
import { calendarEventInputSchema, calendarEventPatchSchema } from './calendar';
import { profileSchema } from './profile';
import { strengthExerciseSchema, strengthPrefsSchema } from './strength';

const session = { exercises: [{ exerciseId: 'goblet-squat', sets: 3, reps: '8' }] };

describe('strength schemas (DECISIONS #119)', () => {
  it('takes a catalog exercise, or a custom one with a name and how-to', () => {
    expect(strengthExerciseSchema.safeParse({ exerciseId: 'goblet-squat', sets: 3, reps: '8' }).success).toBe(true);
    expect(strengthExerciseSchema.safeParse({ name: 'Towel row', sets: 2, reps: '10', howTo: ['Pull'] }).success).toBe(true);
    expect(strengthExerciseSchema.safeParse({ name: 'Towel row', sets: 2, reps: '10' }).success).toBe(false);
    expect(strengthExerciseSchema.safeParse({ sets: 2, reps: '10' }).success).toBe(false);
  });

  it('puts exercises on strength sessions only, and never a workout', () => {
    const base = { date: '2026-11-10', type: 'strength', title: 'Lower body' };
    expect(calendarEventInputSchema.safeParse({ ...base, kind: 'strength', strength: session }).success).toBe(true);
    expect(calendarEventInputSchema.safeParse({ ...base, kind: 'ride', strength: session }).success).toBe(false);
    expect(calendarEventInputSchema.safeParse({ ...base, kind: 'strength', workoutId: 'w1' }).success).toBe(false);
  });

  it('adds no defaults to a patch (rule 1b)', () => {
    expect(calendarEventPatchSchema.parse({ strength: session })).toEqual({ strength: session });
    expect(strengthPrefsSchema.partial().parse({})).toEqual({});
  });

  it('keeps the profile valid with or without strength settings', () => {
    const profile = { weightKg: 80 };
    expect(profileSchema.parse(profile).strength).toBeUndefined();
    const on = profileSchema.parse({ ...profile, strength: { enabled: true, equipment: 'home', days: ['tue'] } });
    expect(on.strength).toEqual({ enabled: true, equipment: 'home', days: ['tue'] });
    expect(profileSchema.safeParse({ ...profile, strength: { enabled: true, minutesPerSession: 5 } }).success).toBe(false);
  });
});
