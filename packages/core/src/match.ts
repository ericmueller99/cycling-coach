import type { SessionKind, SessionType } from '@cycling-coach/shared';
import { CYCLING_SPORT, STRENGTH_SPORT } from './rides';

export interface MatchableEvent {
  id: string;
  date: string;
  type: SessionType;
  status: 'planned' | 'done' | 'skipped' | 'missed';
  durationMin?: number | undefined;
  activityId?: string | undefined;
  /** The intervals.icu event this session is mirrored to, for intervals.icu's own pairing. */
  intervalsEventId?: number | undefined;
  /** Rides the user unlinked from this session — never paired with it again. */
  ignoredActivityIds?: readonly string[] | undefined;
  /** Rides the user grouped into this session — taken, so never matched to another one. */
  extraActivityIds?: readonly string[] | undefined;
  /** A real-world event's distance, so its ride can be told by length rather than name (DECISIONS #98). */
  distanceKm?: number | undefined;
  /** `race` holds out for its race ride whatever its colour `type` (DECISIONS #117). */
  kind?: SessionKind | undefined;
  /** The Zwift route a race follows, by its lengths: the race's distance when it has no `distanceKm` (DECISIONS #117). */
  route?: { lapKm: number; leadinKm: number; laps?: number | undefined } | undefined;
}

export interface MatchableActivity {
  id: string;
  /** Local start, `YYYY-MM-DDTHH:mm:ss`. */
  startLocal: string;
  name: string;
  sportType: string;
  movingSec: number;
  /** intervals.icu paired this ride with one of its planned events. */
  pairedEventId?: number | undefined;
  distanceKm?: number | undefined;
}

const RACE = /\b(race|racing|ladder|zrl|crit|criterium|time trial|tt|ttt)\b/i;
/** A warm-up named after its race ("ZRL TTT Warm-up") is never the race. */
const WARMUP = /\b(warm[- ]?up|cool[- ]?down)\b/i;
const STRUCTURED = /\b(workout|interval|intervals|vo2|threshold|sweet ?spot|over-?unders?|\d+x\d+)\b/i;
/** How far a ride's distance may be from an event's and still be the event: a missed turn, a neutral roll-out. */
const EVENT_DISTANCE_SLACK = 0.25;

/**
 * How long the race is: a real-world event's distance, or its Zwift route's lead-in and laps. A route with no laps
 * set is at least one lap (as its card shows it), so that's a minimum, not the length (DECISIONS #117).
 */
export function raceDistance(e: Pick<MatchableEvent, 'distanceKm' | 'route'>): { km: number; exact: boolean } | null {
  if (e.distanceKm && e.distanceKm > 0) return { km: e.distanceKm, exact: true };
  const r = e.route;
  if (!r || !(r.lapKm > 0)) return null;
  const laps = r.laps && r.laps > 0 ? r.laps : undefined;
  return { km: r.leadinKm + (laps ?? 1) * r.lapKm, exact: laps !== undefined };
}

const isRaceSession = (e: MatchableEvent) => e.type === 'race' || e.kind === 'race';
const raceName = (name: string) => RACE.test(name) && !WARMUP.test(name);

/**
 * Whether a ride looks like this race. When the race's length is known (#98's distance, or a Zwift route), the
 * ride's length decides, since a warm-up is often named after its race; otherwise the name does (DECISIONS #117).
 */
function looksLikeRace(e: MatchableEvent, a: MatchableActivity): boolean {
  const d = raceDistance(e);
  if (d && a.distanceKm) {
    return d.exact ? Math.abs(a.distanceKm - d.km) / d.km <= EVENT_DISTANCE_SLACK : a.distanceKm >= d.km * (1 - EVENT_DISTANCE_SLACK);
  }
  return raceName(a.name);
}

/** A strength session takes strength activities, and every other session takes rides (DECISIONS #119). */
function fits(e: MatchableEvent, a: MatchableActivity): boolean {
  return e.kind === 'strength' ? STRENGTH_SPORT.test(a.sportType) : CYCLING_SPORT.test(a.sportType);
}

function score(e: MatchableEvent, a: MatchableActivity): number {
  // A strength session goes by length alone: there's no name or race to read.
  if (e.kind === 'strength') return e.durationMin ? 1 - Math.min(1, Math.abs(a.movingSec / 60 - e.durationMin) / e.durationMin) : 0;
  const raceSession = isRaceSession(e);
  const isRace = raceSession ? looksLikeRace(e, a) : raceName(a.name);
  let s = 0;
  if (raceSession) {
    s += isRace ? 3 : -1;
    // Of two rides that both look like the race, the one nearer its length.
    const d = raceDistance(e);
    if (isRace && d && a.distanceKm) s += 1 - Math.min(1, Math.abs(a.distanceKm - d.km) / d.km);
  } else {
    switch (e.type) {
      case 'intervals':
      case 'openers':
        s += STRUCTURED.test(a.name) ? 2 : 0;
        s -= isRace ? 2 : 0;
        break;
      case 'endurance':
      case 'recovery':
        s -= isRace ? 2 : 0;
        break;
    }
  }
  if (e.durationMin) {
    const ratio = Math.abs(a.movingSec / 60 - e.durationMin) / e.durationMin;
    s += 1 - Math.min(1, ratio);
  }
  // A 10-minute spin before a race is a warm-up, not the session.
  if (a.movingSec < 15 * 60) s -= 1;
  return s;
}

/**
 * intervals.icu can pair a race with the warm-up, which uploads first. A matched session is closed,
 * so a race session waits out its day for a ride that looks like the race (by length when known, else by
 * name), and only then takes the pairing (DECISIONS #68, #117).
 */
function holdsOutForRace(e: MatchableEvent, paired: MatchableActivity, rides: readonly MatchableActivity[], today: string): boolean {
  if (!isRaceSession(e) || looksLikeRace(e, paired)) return false;
  return e.date >= today || rides.some((r) => r.startLocal.slice(0, 10) === e.date && looksLikeRace(e, r));
}

/**
 * Pair completed rides with planned sessions on the same local day. A strength session pairs with a
 * strength activity (WeightTraining and the like) instead, and a ride never pairs with it (DECISIONS #119).
 *
 * intervals.icu's own pairing (`pairedEventId`) wins, except that a race session holds out for a
 * ride that looks like the race (see `holdsOutForRace`). Everything else is matched greedily by
 * score. `planned` and `missed` sessions are open — a late upload un-misses one — and an
 * activity is used at most once, and never with a session it was unlinked from. A pair needs a non-negative score: a race on a recovery day stays
 * unmatched rather than silently ticking the recovery session off.
 */
export function matchActivities(
  events: readonly MatchableEvent[],
  activities: readonly MatchableActivity[],
  today: string,
): { eventId: string; activityId: string }[] {
  const taken = new Set(events.flatMap((e) => [e.activityId, ...(e.extraActivityIds ?? [])]).filter(Boolean));
  const open = events.filter((e) => (e.status === 'planned' || e.status === 'missed') && !e.activityId);
  const candidates = activities.filter((a) => (CYCLING_SPORT.test(a.sportType) || STRENGTH_SPORT.test(a.sportType)) && !taken.has(a.id));
  const rides = candidates.filter((a) => CYCLING_SPORT.test(a.sportType));

  const out: { eventId: string; activityId: string }[] = [];
  const usedEvents = new Set<string>();
  const usedActivities = new Set<string>();

  for (const a of candidates) {
    if (a.pairedEventId === undefined) continue;
    const e = open.find((x) => x.intervalsEventId === a.pairedEventId && !x.ignoredActivityIds?.includes(a.id));
    if (!e || usedEvents.has(e.id) || !fits(e, a) || holdsOutForRace(e, a, rides, today)) continue;
    usedEvents.add(e.id);
    usedActivities.add(a.id);
    out.push({ eventId: e.id, activityId: a.id });
  }

  const pairs: { eventId: string; activityId: string; score: number }[] = [];
  for (const e of open) {
    if (usedEvents.has(e.id)) continue;
    for (const a of candidates) {
      if (usedActivities.has(a.id) || a.startLocal.slice(0, 10) !== e.date || e.ignoredActivityIds?.includes(a.id) || !fits(e, a)) continue;
      const s = score(e, a);
      if (s >= 0) pairs.push({ eventId: e.id, activityId: a.id, score: s });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  for (const p of pairs) {
    if (usedEvents.has(p.eventId) || usedActivities.has(p.activityId)) continue;
    usedEvents.add(p.eventId);
    usedActivities.add(p.activityId);
    out.push({ eventId: p.eventId, activityId: p.activityId });
  }
  return out;
}

/** Planned sessions whose day is over without a ride: they become `missed`. */
export function missedEventIds(events: readonly MatchableEvent[], today: string): string[] {
  return events.filter((e) => e.status === 'planned' && !e.activityId && e.date < today).map((e) => e.id);
}
