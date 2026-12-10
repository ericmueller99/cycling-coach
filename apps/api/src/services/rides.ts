import { matchActivities, missedEventIds, shadowedRides } from '@cycling-coach/core';
import {
  deleteActivities,
  getStoredActivity,
  listActivities,
  listEvents,
  markRidesRemoved,
  patchEvent,
  removeRideReferences,
  replaceRideReferences,
  type Collections,
} from '@cycling-coach/db';
import type { IsoDate } from '@cycling-coach/shared';
import type { ServiceFailure } from '../app';
import { stampDefaultBikes } from './equipment';

/** A Zwift route's lengths by Zwift's route id: `ZwiftRouteData` in a running app, so a race's ride can be told by length (DECISIONS #117). */
export interface RouteLengths {
  info(id: number): { lapKm: number; leadinKm: number } | null;
}

/** How far back `Core.rides` settles after new rides. The sync passes its own window. */
export const MATCH_DAYS = 21;

/**
 * Put the stored rides in order, whichever source just wrote (DECISIONS #71): drop second-source rides
 * intervals.icu also has, give new rides their default bike, then tick off sessions from what's left and mark the missed ones.
 */
export async function settleRides(
  c: Collections,
  userId: string,
  from: IsoDate,
  today: IsoDate,
  now: Date,
  routes?: RouteLengths,
): Promise<{ matched: number; missed: number }> {
  const listed = await listActivities(c, userId, from, today);
  const shadowed = shadowedRides(listed);
  for (const { id, twinId } of shadowed) await replaceRideReferences(c, userId, id, twinId, now);
  await deleteActivities(c, userId, shadowed.map((s) => s.id));

  // New rides take their kind's default bike, once (DECISIONS #114).
  await stampDefaultBikes(c, userId, now, from);

  const gone = new Set(shadowed.map((s) => s.id));
  const rides = listed.filter((a) => !gone.has(a.id));
  const events = await listEvents(c, userId, from, today);
  const matchable = events.map((e) => {
    const route = e.zwiftRouteId !== undefined ? routes?.info(e.zwiftRouteId) : null;
    return {
      ...e,
      intervalsEventId: e.intervals?.eventId,
      distanceKm: e.eventInfo?.distanceKm,
      ...(route ? { route: { lapKm: route.lapKm, leadinKm: route.leadinKm, laps: e.zwiftLaps } } : {}),
    };
  });
  const pairs = matchActivities(
    matchable,
    rides.map((a) => ({
      id: a.id,
      startLocal: a.startLocal,
      name: a.name,
      sportType: a.type,
      movingSec: a.movingSec,
      pairedEventId: a.pairedEventId,
      ...(a.distanceM > 0 ? { distanceKm: a.distanceM / 1000 } : {}),
    })),
    today,
  );
  for (const p of pairs) await patchEvent(c, userId, p.eventId, { status: 'done', activityId: p.activityId }, now);
  const matchedIds = new Set(pairs.map((p) => p.eventId));
  const missed = missedEventIds(matchable.filter((e) => !matchedIds.has(e.id)), today);
  for (const id of missed) await patchEvent(c, userId, id, { status: 'missed' }, now);
  return { matched: pairs.length, missed: missed.length };
}

/**
 * The athlete removes a ride, such as a second recording of the same ride (DECISIONS #121). It's remembered,
 * so the sync never writes it again while intervals.icu still lists it. A session's ride comes out of the
 * session first: removing it there would leave a done session with no ride.
 */
export async function removeRide(c: Collections, userId: string, id: string, now: Date): Promise<ServiceFailure | null> {
  if (!(await getStoredActivity(c, userId, id))) return { error: 'That ride isn’t here.', status: 404 };
  const onSession = await c.calendarEvents.countDocuments({ userId, $or: [{ activityId: id }, { extraActivityIds: id }] }, { limit: 1 });
  if (onSession) return { error: 'This ride is part of a session. Take it out of the session first.', status: 409 };
  await markRidesRemoved(c, userId, [id], now);
  await removeRideReferences(c, userId, [id], now);
  await deleteActivities(c, userId, [id]);
  return null;
}
