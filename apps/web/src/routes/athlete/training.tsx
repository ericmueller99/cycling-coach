import {
  STRENGTH_EQUIPMENT_BLURB,
  STRENGTH_EQUIPMENT_LABEL,
  STRENGTH_EXPERIENCE_LABEL,
  strengthEquipment,
  strengthExperience,
  TRAINING_APPROACH_BLURB,
  TRAINING_APPROACH_LABEL,
  trainingApproaches,
  TRAINING_PREFERENCE_BLURB,
  TRAINING_PREFERENCE_LABEL,
  trainingPreferences,
  WEEKDAY_LABEL,
  weekdays,
  type Profile,
  type StrengthPrefs,
  type UsualWeek,
  type Weekday,
} from '@cycling-coach/shared';
import { useEffect, useState } from 'react';
import { Button, Card, Chip, ErrorNote, SectionLabel, SwitchRow } from '../../components/ui';
import { errorMessage, useProfileMutations } from '../../lib/queries';
import { inputCls } from './shared';

const dayCls = (on: boolean) => `min-h-10 min-w-11 rounded-lg border-[1.5px] px-2 text-[13px] font-semibold text-ink ${on ? 'border-accent-ring bg-accent-tint' : 'border-line-strong bg-surface'}`;

const choiceCls = (on: boolean) => `min-h-11 rounded-[10px] border-2 px-3 py-2 text-left text-ink ${on ? 'border-accent-ring bg-accent-tint' : 'border-line bg-surface'}`;

/** How hard they want to go, what kind of training, when they can ride, and strength. All optional (DECISIONS #86, #103, #119). */
export function TrainingCard({ profile }: { profile: Profile }) {
  const { saveProfile } = useProfileMutations();
  const saved = profile.usualWeek;
  const [usual, setUsual] = useState(!!saved);
  const [days, setDays] = useState<UsualWeek['days']>(saved?.days ?? []);
  const [hours, setHours] = useState(saved?.hoursPerWeek?.toString() ?? '');
  useEffect(() => {
    setUsual(!!saved);
    setDays(saved?.days ?? []);
    setHours(saved?.hoursPerWeek?.toString() ?? '');
  }, [saved]);

  const toggleDay = (d: UsualWeek['days'][number]) => setDays(weekdays.filter((w) => (w === d ? !days.includes(d) : days.includes(w))));
  const hoursNum = hours === '' ? undefined : Number(hours);
  const hoursOk = hoursNum === undefined || (hoursNum >= 1 && hoursNum <= 40);
  const dirty = days.join() !== (saved?.days ?? []).join() || hoursNum !== saved?.hoursPerWeek;
  const tellCoach = () => {
    setUsual(false);
    if (saved) saveProfile.mutate({ ...profile, usualWeek: undefined });
  };

  return (
    <Card className="flex flex-col gap-3.5 p-[18px]">
      <h2 className="m-0 text-base">Training</h2>
      <SectionLabel>How hard do you want to go?</SectionLabel>
      <div role="group" aria-label="How hard do you want to go?" className="flex flex-col gap-2">
        {trainingPreferences.map((p) => {
          const on = profile.trainingPreference === p;
          return (
            <button key={p} type="button" aria-pressed={on} disabled={saveProfile.isPending} onClick={() => saveProfile.mutate({ ...profile, trainingPreference: p })} className={choiceCls(on)}>
              <span className="block font-semibold">{TRAINING_PREFERENCE_LABEL[p]}</span>
              <span className="block text-[13px] text-muted">{TRAINING_PREFERENCE_BLURB[p]}</span>
            </button>
          );
        })}
      </div>
      <SectionLabel>What kind of training?</SectionLabel>
      <div role="group" aria-label="What kind of training?" className="flex flex-col gap-2">
        {trainingApproaches.map((a) => {
          const on = (profile.trainingApproach ?? 'auto') === a;
          return (
            <button key={a} type="button" aria-pressed={on} disabled={saveProfile.isPending} onClick={() => saveProfile.mutate({ ...profile, trainingApproach: a })} className={choiceCls(on)}>
              <span className="block font-semibold">{TRAINING_APPROACH_LABEL[a]}</span>
              <span className="block text-[13px] text-muted">{TRAINING_APPROACH_BLURB[a]}</span>
            </button>
          );
        })}
      </div>
      <SectionLabel>When you can ride</SectionLabel>
      <div role="group" aria-label="When you can ride" className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!usual} onClick={tellCoach} className={`${choiceCls(!usual)} font-semibold`}>
          Tell my coach when I chat
        </button>
        <button type="button" aria-pressed={usual} onClick={() => setUsual(true)} className={`${choiceCls(usual)} font-semibold`}>
          Set a usual week
        </button>
      </div>
      {usual ? (
        <div className="flex flex-col gap-2.5">
          <div role="group" aria-label="Days you usually ride" className="flex flex-wrap gap-1.5">
            {weekdays.map((d) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(d)}
                  className={dayCls(on)}
                >
                  {WEEKDAY_LABEL[d]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Hours a week (optional)
              <input type="number" min={1} max={40} step="any" value={hours} onChange={(e) => setHours(e.target.value)} className={`${inputCls} w-28`} />
            </label>
            <Button
              variant={dirty ? 'primary' : 'neutral'}
              size="sm"
              disabled={!dirty || !hoursOk || (!days.length && hoursNum === undefined) || saveProfile.isPending}
              onClick={() => saveProfile.mutate({ ...profile, usualWeek: { days, ...(hoursNum !== undefined ? { hoursPerWeek: hoursNum } : {}) } })}
            >
              {saveProfile.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </Button>
          </div>
          <div className="text-xs text-muted">Your coach plans from this. Anything you say in chat beats it.</div>
        </div>
      ) : (
        <div className="text-xs text-muted">Your coach asks when it needs to, so your week can change as much as it likes.</div>
      )}
      <StrengthSettings profile={profile} />
      {saveProfile.error && <ErrorNote>{errorMessage(saveProfile.error)}</ErrorNote>}
    </Card>
  );
}

const SESSIONS_A_WEEK = [1, 2, 3] as const;
const MINUTES = [20, 30, 45, 60] as const;

/** The settings without the switch, so a draft can be compared with what's saved. */
const settingsKey = (st: Omit<StrengthPrefs, 'enabled'>) =>
  JSON.stringify([st.equipment ?? null, st.experience ?? null, st.sessionsPerWeek ?? null, st.minutesPerSession ?? null, st.days ?? []]);

/**
 * Strength training (DECISIONS #119): the switch saves at once; the settings are limits the coach
 * plans within, saved together. Switching off keeps them for next time.
 */
function StrengthSettings({ profile }: { profile: Profile }) {
  const { saveProfile } = useProfileMutations();
  const saved = profile.strength;
  const on = !!saved?.enabled;
  const [draft, setDraft] = useState<Omit<StrengthPrefs, 'enabled'>>(saved ?? {});
  useEffect(() => setDraft(saved ?? {}), [saved]);
  const set = (p: Partial<Omit<StrengthPrefs, 'enabled'>>) => setDraft((d) => compactPrefs({ ...d, ...p }));
  const dirty = settingsKey(draft) !== settingsKey(saved ?? {});
  const save = (enabled: boolean) => saveProfile.mutate({ ...profile, strength: compactPrefs({ ...draft, enabled }) });
  const toggleDay = (d: Weekday) => {
    const days = weekdays.filter((w) => (w === d ? !draft.days?.includes(d) : draft.days?.includes(w)));
    set({ days: days.length ? days : undefined });
  };

  return (
    <>
      <SectionLabel>Strength training</SectionLabel>
      <SwitchRow
        on={on}
        onChange={save}
        label="Add strength training to my plan"
        hint="Your coach fits strength work for cyclists around your rides, and decides how much you need."
      />
      {on && (
        <div className="flex flex-col gap-3">
          <div role="group" aria-label="Where you train" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Where you train</span>
            <div className="grid grid-cols-3 gap-2 mobile:grid-cols-1">
              {strengthEquipment.map((e) => (
                <button key={e} type="button" aria-pressed={draft.equipment === e} onClick={() => set({ equipment: draft.equipment === e ? undefined : e })} className={choiceCls(draft.equipment === e)}>
                  <span className="block font-semibold">{STRENGTH_EQUIPMENT_LABEL[e]}</span>
                  <span className="block text-xs text-muted">{STRENGTH_EQUIPMENT_BLURB[e]}</span>
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Experience" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Experience</span>
            <div className="grid grid-cols-2 gap-2">
              {strengthExperience.map((x) => (
                <button key={x} type="button" aria-pressed={draft.experience === x} onClick={() => set({ experience: draft.experience === x ? undefined : x })} className={`${choiceCls(draft.experience === x)} font-semibold`}>
                  {STRENGTH_EXPERIENCE_LABEL[x]}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Sessions a week, at most" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Sessions a week, at most</span>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={draft.sessionsPerWeek === undefined} onClick={() => set({ sessionsPerWeek: undefined })}>
                Coach decides
              </Chip>
              {SESSIONS_A_WEEK.map((n) => (
                <Chip key={n} on={draft.sessionsPerWeek === n} onClick={() => set({ sessionsPerWeek: n })}>
                  {n}
                </Chip>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Time per session, at most" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Time per session, at most</span>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={draft.minutesPerSession === undefined} onClick={() => set({ minutesPerSession: undefined })}>
                Coach decides
              </Chip>
              {MINUTES.map((m) => (
                <Chip key={m} on={draft.minutesPerSession === m} onClick={() => set({ minutesPerSession: m })}>
                  {m} min
                </Chip>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Days that suit strength" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Days that suit (optional)</span>
            <div className="flex flex-wrap gap-1.5">
              {weekdays.map((d) => {
                const picked = !!draft.days?.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={picked} onClick={() => toggleDay(d)} className={dayCls(picked)}>
                    {WEEKDAY_LABEL[d]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant={dirty ? 'primary' : 'neutral'} size="sm" disabled={!dirty || saveProfile.isPending} onClick={() => save(true)}>
              {saveProfile.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </Button>
            <span className="text-xs text-muted">These are limits, not targets. Your coach may plan less, and says why.</span>
          </div>
        </div>
      )}
    </>
  );
}

/** Drops unset settings, so the saved object only holds what was chosen. */
function compactPrefs<T extends Partial<StrengthPrefs>>(st: T): T {
  return Object.fromEntries(Object.entries(st).filter(([, v]) => v !== undefined)) as T;
}
