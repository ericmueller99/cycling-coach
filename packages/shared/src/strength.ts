import { z } from 'zod';
import { weekdays } from './common';

/**
 * Strength training for cyclists (DECISIONS #119). The athlete opts in and sets limits; the coach
 * decides what goes on the calendar. No `.default()` anywhere: these sit inside the profile and
 * calendar patch schemas (rule 1b).
 */

/** What the athlete can train with, which decides the exercises the coach may pick. */
export const strengthEquipment = ['bodyweight', 'home', 'gym'] as const;
export const strengthEquipmentSchema = z.enum(strengthEquipment);
export type StrengthEquipment = z.infer<typeof strengthEquipmentSchema>;
export const STRENGTH_EQUIPMENT_LABEL: Record<StrengthEquipment, string> = { bodyweight: 'Bodyweight', home: 'Home', gym: 'Gym' };
export const STRENGTH_EQUIPMENT_BLURB: Record<StrengthEquipment, string> = {
  bodyweight: 'No equipment: floor, a chair or a step.',
  home: 'Dumbbells, a kettlebell or bands.',
  gym: 'Barbells, racks, cables and machines.',
};

export const strengthExperience = ['new', 'experienced'] as const;
export const strengthExperienceSchema = z.enum(strengthExperience);
export type StrengthExperience = z.infer<typeof strengthExperienceSchema>;
export const STRENGTH_EXPERIENCE_LABEL: Record<StrengthExperience, string> = { new: 'New to lifting', experienced: 'Experienced' };

/**
 * The athlete's strength settings. Everything but `enabled` is optional, and unset means the coach
 * decides. Sessions a week and minutes are ceilings, never targets.
 */
export const strengthPrefsSchema = z.object({
  enabled: z.boolean(),
  sessionsPerWeek: z.number().int().min(1).max(4).optional(),
  minutesPerSession: z.number().int().min(10).max(120).optional(),
  equipment: strengthEquipmentSchema.optional(),
  experience: strengthExperienceSchema.optional(),
  /** Days strength fits best. Unset: the coach places it around the rides. */
  days: z.array(z.enum(weekdays)).max(7).optional(),
});
export type StrengthPrefs = z.infer<typeof strengthPrefsSchema>;

/**
 * One exercise in a session: a catalog exercise by `exerciseId` (its how-to comes from the app), or a
 * custom one the coach wrote, with a `name` and its own `howTo`.
 */
export const strengthExerciseSchema = z
  .object({
    /** An id from the app's exercise catalog (core `STRENGTH_EXERCISES`). */
    exerciseId: z.string().max(60).optional(),
    /** Filled from the catalog for a catalog exercise; required for a custom one. */
    name: z.string().min(1).max(60).optional(),
    sets: z.number().int().min(1).max(10),
    /** "8", "8/leg", "30 s", "5 each side". */
    reps: z.string().min(1).max(20),
    /** "RPE 7", "bodyweight", "moderate dumbbells", "60 kg". */
    load: z.string().max(40).optional(),
    restSec: z.number().int().min(0).max(600).optional(),
    /** A note for this session, e.g. "slow 3-second lower". */
    note: z.string().max(200).optional(),
    /** Steps for a custom exercise. Catalog exercises use the app's own. */
    howTo: z.array(z.string().min(1).max(200)).max(6).optional(),
  })
  .superRefine((e, ctx) => {
    if (!e.exerciseId && !(e.name && e.howTo?.length)) {
      ctx.addIssue({ code: 'custom', path: ['exerciseId'], message: 'Give a catalog exerciseId, or a custom exercise with a name and howTo steps.' });
    }
  });
export type StrengthExercise = z.infer<typeof strengthExerciseSchema>;

/** What a strength session holds: its exercises, in order. */
export const strengthSessionSchema = z.object({
  /** "Lower body + core", "Single-leg strength". */
  focus: z.string().max(80).optional(),
  exercises: z.array(strengthExerciseSchema).min(1).max(12),
});
export type StrengthSession = z.infer<typeof strengthSessionSchema>;
