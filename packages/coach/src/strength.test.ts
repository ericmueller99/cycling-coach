import type { CalendarEvent, StrengthPrefs } from '@cycling-coach/shared';
import { describe, expect, it, vi } from 'vitest';
import { renderAthleteBlock, renderCalendarBlock } from './context';
import { runTool, type CoachPorts, type NewProposal } from './tools';

const TODAY = '2026-11-07';

const athlete = (strength?: StrengthPrefs) =>
  renderAthleteBlock({
    profile: { ftpZwift: 280, weightKg: 75, weightSource: 'manual', timezone: 'UTC', ...(strength ? { strength } : {}) },
    powerBests: [],
    goals: [],
    memories: [],
    shortTerm: [],
    workouts: [],
  } as unknown as Parameters<typeof renderAthleteBlock>[0]);

describe('the coach sees strength settings only when they are on (DECISIONS #119)', () => {
  it('leaves strength out when it is off or never set', () => {
    expect(athlete()).not.toContain('Strength');
    expect(athlete({ enabled: false, equipment: 'gym' })).not.toContain('Strength');
  });

  it('says what is set and leaves the rest to the coach', () => {
    const block = athlete({ enabled: true, equipment: 'gym', experience: 'experienced', sessionsPerWeek: 2, minutesPerSession: 45, days: ['tue', 'thu'] });
    expect(block).toContain('Strength training: on · equipment: gym · experienced · up to 2 a week · up to 45 min a session · prefers Tue, Thu');
    expect(athlete({ enabled: true })).toContain('Strength training: on · equipment not set\n');
  });

  it('lists only the exercises their equipment and experience allow', () => {
    const body = athlete({ enabled: true, equipment: 'bodyweight', experience: 'new' });
    expect(body).toContain('# Strength exercises');
    expect(body).toContain('- bulgarian-split-squat · Bulgarian split squat');
    expect(body).not.toContain('goblet-squat');
    expect(body).not.toContain('box-jump');
    expect(athlete({ enabled: true, equipment: 'gym' })).toContain('- back-squat · Back squat · Squat · gym, experienced only');
  });

  it('shows past exercises in the calendar, so the next session can progress', () => {
    const done = {
      id: 's1',
      date: '2026-11-03',
      kind: 'strength',
      type: 'strength',
      title: 'Lower body',
      tentative: false,
      status: 'done',
      source: 'coach',
      durationMin: 30,
      strength: { exercises: [{ exerciseId: 'goblet-squat', name: 'Goblet squat', sets: 3, reps: '8', load: 'RPE 7' }] },
    } as CalendarEvent;
    const block = renderCalendarBlock([done], '2026-10-24', '2026-11-14');
    expect(block).toContain('· strength · strength · Lower body · 30 min · done, not yet synced · exercises: goblet-squat 3×8 RPE 7');
  });
});

describe('propose_plan and strength sessions', () => {
  function ports(strength?: StrengthPrefs, over: Partial<CoachPorts> = {}) {
    const createProposal = vi.fn(async (_p: NewProposal) => ({ id: 'prop1' })) as unknown as CoachPorts['createProposal'] & ReturnType<typeof vi.fn>;
    const all = {
      createProposal,
      getCalendarEvent: async () => null,
      workoutLengths: async () => new Map(),
      strengthPrefs: async () => strength,
      ...over,
    } as unknown as CoachPorts;
    return { ctx: { toolUseId: 'u1', today: TODAY, ports: all }, createProposal };
  }
  const item = (over: Record<string, unknown> = {}) => ({
    date: '2026-11-10',
    kind: 'strength',
    type: 'endurance',
    title: 'Lower body + core',
    durationMin: 30,
    strength: { exercises: [{ exerciseId: 'goblet-squat', sets: 3, reps: '8' }, { name: 'Towel row', sets: 2, reps: '10', howTo: ['Pull'] }] },
    ...over,
  });
  const on = { enabled: true };

  it('stores named exercises and the strength colour', async () => {
    const { ctx, createProposal } = ports(on);
    const out = await runTool('propose_plan', { title: 'Week', items: [item()] }, ctx);
    expect(out.isError).toBeFalsy();
    const sent = createProposal.mock.calls[0]![0] as unknown as { items: { type: string; strength: { exercises: { name?: string }[] } }[] };
    expect(sent.items[0]!.type).toBe('strength');
    expect(sent.items[0]!.strength.exercises.map((e) => e.name)).toEqual(['Goblet squat', 'Towel row']);
  });

  it('refuses strength when the athlete has it switched off', async () => {
    for (const prefs of [undefined, { enabled: false }]) {
      const { ctx, createProposal } = ports(prefs);
      const out = await runTool('propose_plan', { title: 'Week', items: [item()] }, ctx);
      expect(out.isError).toBe(true);
      expect(out.content).toContain('switched off');
      expect(createProposal).not.toHaveBeenCalled();
    }
  });

  it('refuses unknown exercise ids with the closest ones, a missing length, or no exercises', async () => {
    const { ctx } = ports(on);
    const unknown = await runTool('propose_plan', { title: 'Week', items: [item({ strength: { exercises: [{ exerciseId: 'bulgarian-squat', sets: 3, reps: '8' }] } })] }, ctx);
    expect(unknown.isError).toBe(true);
    expect(unknown.content).toContain('"bulgarian-squat" is not in the exercise catalog (closest: bulgarian-split-squat');
    const noLength = await runTool('propose_plan', { title: 'Week', items: [item({ durationMin: undefined })] }, ctx);
    expect(noLength.content).toContain('needs durationMin');
    const empty = await runTool('propose_plan', { title: 'Week', items: [item({ strength: undefined })] }, ctx);
    expect(empty.content).toContain('needs strength.exercises');
  });

  it('leaves plans without strength alone, without reading the settings', async () => {
    const strengthPrefs = vi.fn(async () => undefined);
    const { ctx } = ports(undefined, { strengthPrefs });
    const out = await runTool('propose_plan', { title: 'Week', items: [{ date: '2026-11-10', kind: 'ride', type: 'endurance', title: 'Z2', durationMin: 60 }] }, ctx);
    expect(out.isError).toBeFalsy();
    expect(strengthPrefs).not.toHaveBeenCalled();
  });

  it("won't turn a ride into strength in a change card", async () => {
    const ride = { id: 'r1', date: '2026-11-10', kind: 'ride', type: 'endurance', title: 'Z2' } as CalendarEvent;
    const { ctx } = ports(on, { getCalendarEvent: async () => ride });
    const out = await runTool('propose_calendar_changes', { title: 'Swap', changes: [{ op: 'update', eventId: 'r1', patch: { kind: 'strength' } }] }, ctx);
    expect(out.isError).toBe(true);
    expect(out.content).toContain('Remove it and add the new session');
  });

  it('resolves new exercises on a strength session update', async () => {
    const { ctx, createProposal } = ports(on);
    const out = await runTool(
      'propose_calendar_changes',
      { title: 'Heavier', changes: [{ op: 'update', eventId: 's1', patch: { strength: { exercises: [{ exerciseId: 'romanian-deadlift', sets: 4, reps: '5' }] } } }] },
      ctx,
    );
    expect(out.isError).toBeFalsy();
    const sent = createProposal.mock.calls[0]![0] as unknown as { items: { patch: { strength: { exercises: { name?: string }[] } } }[] };
    expect(sent.items[0]!.patch.strength.exercises[0]!.name).toBe('Romanian deadlift');
  });
});
