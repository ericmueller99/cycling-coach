import { collections, createEvent, deleteActivities, ensureIndexes, getEvent, listActivities, removedRideIds, removeRideReferences, rideIdsFrom, saveActivities, type Collections } from '@cycling-coach/db';
import type { Activity } from '@cycling-coach/shared';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeRide, settleRides } from './rides';

let server: MongoMemoryServer;
let client: MongoClient;
let c: Collections;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = new MongoClient(server.getUri());
  await client.connect();
  const db = client.db('rides_test');
  await ensureIndexes(db);
  c = collections(db);
}, 120_000);

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

const U = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const V = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const NOW = new Date('2026-11-03T12:00:00Z');
const DAY = '2026-11-02';
const TODAY = '2026-11-03';

const ride = (id: string, over: Partial<Activity> = {}): Activity => ({ id, name: 'Endurance', type: 'Ride', startLocal: `${DAY}T09:00:00`, distanceM: 30000, movingSec: 3600, elapsedSec: 3600, ...over });
const garmin = (id: string, over: Partial<Activity> = {}) => ride(`garmin:${id}`, { provider: 'garmin', sourceLabel: 'Garmin Edge 840', ...over });
const session = (userId = U) => createEvent(c, userId, { date: DAY, kind: 'ride', type: 'endurance', title: 'Endurance', durationMin: 60 } as never, { source: 'app' } as never, NOW);

beforeEach(async () => {
  await Promise.all([c.activities.deleteMany({}), c.calendarEvents.deleteMany({}), c.sessionFeedback.deleteMany({}), c.removedRides.deleteMany({}), c.rideBikes.deleteMany({})]);
});

describe('removing a source’s rides', () => {
  const purge = async () => {
    const ids = await rideIdsFrom(c, U, 'garmin');
    await removeRideReferences(c, U, ids, NOW);
    await deleteActivities(c, U, ids);
  };

  it('leaves the session done, with no ride pointing nowhere', async () => {
    const event = await session();
    await saveActivities(c, U, [garmin('1')], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    await purge();
    const after = await getEvent(c, U, event.id);
    expect(after?.status).toBe('done');
    expect(after?.activityId).toBeUndefined();
    expect(await listActivities(c, U, DAY, TODAY)).toEqual([]);
  });

  it('keeps the session’s other rides', async () => {
    const event = await session();
    await saveActivities(c, U, [garmin('1'), ride('i1', { startLocal: `${DAY}T17:00:00` })], NOW);
    await c.calendarEvents.updateOne({ userId: U }, { $set: { status: 'done', activityId: 'garmin:1', extraActivityIds: ['i1'] } });
    await purge();
    const after = await getEvent(c, U, event.id);
    expect(after?.activityId).toBe('i1');
    expect(after?.extraActivityIds).toBeUndefined();
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id)).toEqual(['i1']);
  });

  it('keeps a session’s rating and drops an unplanned ride’s', async () => {
    await saveActivities(c, U, [garmin('1'), garmin('2', { startLocal: `${DAY}T17:00:00` })], NOW);
    await c.sessionFeedback.insertMany([
      { userId: U, eventId: 'e1', activityId: 'garmin:1', date: DAY, title: 'Endurance', rpe: 5, updatedAt: NOW },
      { userId: U, activityId: 'garmin:2', date: DAY, title: 'Morning ride', rpe: 7, updatedAt: NOW },
    ] as never);
    await purge();
    const left = await c.sessionFeedback.find({ userId: U }).toArray();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ eventId: 'e1', rpe: 5 });
    expect(left[0]?.activityId).toBeUndefined();
  });

  it('never touches another source or athlete', async () => {
    await saveActivities(c, U, [ride('i1', { startLocal: `${DAY}T17:00:00` })], NOW);
    await saveActivities(c, V, [garmin('1')], NOW);
    await purge();
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id)).toEqual(['i1']);
    expect((await listActivities(c, V, DAY, TODAY)).map((a) => a.id)).toEqual(['garmin:1']);
  });
});

describe('settleRides', () => {
  it('tells a race with a Zwift route by its length, not the warm-up named after it (DECISIONS #117)', async () => {
    const race = await createEvent(
      c,
      U,
      { date: DAY, kind: 'race', type: 'race', title: 'TTT', durationMin: 40, zwiftRouteId: 9, startTime: '17:45' } as never,
      { source: 'app' } as never,
      NOW,
    );
    await saveActivities(
      c,
      U,
      [
        ride('wu', { name: 'Zwift - TTT Warm-up', type: 'VirtualRide', startLocal: `${DAY}T17:05:00`, distanceM: 21000, movingSec: 37 * 60 }),
        ride('ttt', { name: 'Zwift - Warm-up then race', type: 'VirtualRide', startLocal: `${DAY}T17:49:00`, distanceM: 32000, movingSec: 44 * 60 }),
      ],
      NOW,
    );
    const routes = { info: (id: number) => (id === 9 ? { lapKm: 31.7, leadinKm: 0.46 } : null) };
    // Both names say warm-up, so only length tells: 21 km is more than a quarter short of one 32 km lap.
    await settleRides(c, U, DAY, TODAY, NOW);
    expect(await getEvent(c, U, race.id)).toMatchObject({ status: 'missed' });
    await settleRides(c, U, DAY, TODAY, NOW, routes);
    expect(await getEvent(c, U, race.id)).toMatchObject({ status: 'done', activityId: 'ttt' });
  });

  it('ticks off a session from a second source’s ride', async () => {
    const event = await session();
    await saveActivities(c, U, [garmin('1')], NOW);
    expect(await settleRides(c, U, DAY, TODAY, NOW)).toMatchObject({ matched: 1 });
    expect(await getEvent(c, U, event.id)).toMatchObject({ status: 'done', activityId: 'garmin:1' });
  });

  it('drops a second-source ride intervals.icu also has', async () => {
    await saveActivities(c, U, [ride('i1'), garmin('1', { startLocal: `${DAY}T09:02:00` })], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id)).toEqual(['i1']);
  });

  it('drops the copy of a ride with a long stop, whichever source arrives first', async () => {
    const stopped = { elapsedSec: 12_600 };
    const riding = { elapsedSec: 10_800 };
    await saveActivities(c, U, [garmin('1', riding)], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    await saveActivities(c, U, [ride('i1', stopped)], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id)).toEqual(['i1']);

    await saveActivities(c, V, [ride('i2', stopped)], NOW);
    await settleRides(c, V, DAY, TODAY, NOW);
    await saveActivities(c, V, [garmin('2', riding)], NOW);
    await settleRides(c, V, DAY, TODAY, NOW);
    expect((await listActivities(c, V, DAY, TODAY)).map((a) => a.id)).toEqual(['i2']);
  });

  it('keeps a second-source ride intervals.icu doesn’t have', async () => {
    await saveActivities(c, U, [ride('i1'), garmin('1', { startLocal: `${DAY}T17:00:00` })], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id).sort()).toEqual(['garmin:1', 'i1']);
  });

  it('moves a session to the surviving ride, so nothing dangles', async () => {
    const event = await session();
    await saveActivities(c, U, [garmin('1')], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    await saveActivities(c, U, [ride('i1')], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect(await getEvent(c, U, event.id)).toMatchObject({ status: 'done', activityId: 'i1' });
  });

  it('moves feedback to the surviving ride', async () => {
    await c.sessionFeedback.insertOne({ userId: U, activityId: 'garmin:1', date: DAY, title: 'Ride', rpe: 5, updatedAt: NOW } as never);
    await saveActivities(c, U, [ride('i1'), garmin('1')], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect((await c.sessionFeedback.findOne({ userId: U }))?.activityId).toBe('i1');
  });

  it('only ever touches this athlete', async () => {
    await saveActivities(c, V, [garmin('1')], NOW);
    await saveActivities(c, U, [ride('i1')], NOW);
    await settleRides(c, U, DAY, TODAY, NOW);
    expect((await listActivities(c, V, DAY, TODAY)).map((a) => a.id)).toEqual(['garmin:1']);
  });
});

describe('removeRide (DECISIONS #121)', () => {
  it('removes an unplanned ride, its rating and its bike, and remembers it', async () => {
    await saveActivities(c, U, [ride('i1'), ride('i2')], NOW);
    await c.sessionFeedback.insertOne({ userId: U, activityId: 'i2', date: DAY, title: 'Indoor Cycling', rpe: 4, updatedAt: NOW } as never);
    await c.rideBikes.insertOne({ userId: U, activityId: 'i2', bikeId: null, how: 'manual', updatedAt: NOW });
    expect(await removeRide(c, U, 'i2', NOW)).toBeNull();
    expect((await listActivities(c, U, DAY, TODAY)).map((a) => a.id)).toEqual(['i1']);
    expect(await c.sessionFeedback.countDocuments({ userId: U })).toBe(0);
    expect(await c.rideBikes.countDocuments({ userId: U })).toBe(0);
    expect([...(await removedRideIds(c, U))]).toEqual(['i2']);
  });

  it('refuses a ride on a session, matched or grouped', async () => {
    await saveActivities(c, U, [ride('i1'), ride('i2', { startLocal: `${DAY}T17:00:00` })], NOW);
    await session();
    await c.calendarEvents.updateOne({ userId: U }, { $set: { status: 'done', activityId: 'i1', extraActivityIds: ['i2'] } });
    expect(await removeRide(c, U, 'i1', NOW)).toMatchObject({ status: 409 });
    expect(await removeRide(c, U, 'i2', NOW)).toMatchObject({ status: 409 });
    expect(await listActivities(c, U, DAY, TODAY)).toHaveLength(2);
  });

  it('only finds this athlete’s rides', async () => {
    await saveActivities(c, V, [ride('i1')], NOW);
    expect(await removeRide(c, U, 'i1', NOW)).toMatchObject({ status: 404 });
    expect(await listActivities(c, V, DAY, TODAY)).toHaveLength(1);
  });
});
