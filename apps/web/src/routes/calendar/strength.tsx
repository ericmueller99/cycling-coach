import { describeDose, exerciseHowTo, exerciseName } from '@cycling-coach/core';
import type { StrengthSession } from '@cycling-coach/shared';
import { useState } from 'react';
import { SectionLabel } from '../../components/ui';

/**
 * A strength session's exercises, in order (DECISIONS #119). Each row opens to its how-to: the app's
 * own steps and cues for a catalog exercise, or the coach's steps for a custom one.
 */
export function StrengthExercises({ strength }: { strength: StrengthSession }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section aria-label="Exercises" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <SectionLabel>Exercises</SectionLabel>
        {strength.focus && <span className="truncate text-xs text-muted">{strength.focus}</span>}
      </div>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {strength.exercises.map((e, i) => {
          const how = exerciseHowTo(e);
          const expanded = open === i;
          const panelId = `strength-how-${i}`;
          return (
            <li key={`${e.exerciseId ?? e.name}-${i}`} className="rounded-[10px] border border-line bg-surface">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setOpen(expanded ? null : i)}
                className="flex min-h-11 w-full items-start gap-2.5 border-0 bg-transparent p-2.5 text-left"
              >
                <span className="w-4 shrink-0 pt-px font-mono text-xs text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">{exerciseName(e)}</span>
                  <span className="block font-mono text-xs text-muted">{describeDose(e)}</span>
                  {e.note && <span className="mt-0.5 block text-xs text-muted">{e.note}</span>}
                </span>
                <span className="shrink-0 pt-px text-xs font-semibold text-accent-ink">{expanded ? 'Hide' : 'How to'}</span>
              </button>
              {expanded && (
                <div id={panelId} className="border-t border-line px-3 pt-2 pb-3 text-[13px]">
                  {how.fromCoach && <div className="mb-1 text-xs font-semibold text-accent-ink">From your coach</div>}
                  {how.steps.length > 0 ? (
                    <ol className="m-0 flex flex-col gap-1 pl-4">
                      {how.steps.map((s, j) => (
                        <li key={j}>{s}</li>
                      ))}
                    </ol>
                  ) : (
                    <div className="text-muted">No steps for this one. Ask your coach how to do it.</div>
                  )}
                  {how.cues.length > 0 && (
                    <>
                      <div className="mt-2 mb-1 text-xs font-semibold text-muted">Keep in mind</div>
                      <ul className="m-0 flex flex-col gap-0.5 pl-4 text-muted">
                        {how.cues.map((c, j) => (
                          <li key={j}>{c}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
