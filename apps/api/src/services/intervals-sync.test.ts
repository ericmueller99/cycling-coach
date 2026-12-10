import { collections, createEvent, createGoal, ensureIndexes, getEvent, listActivities, markRidesRemoved, saveActivities, saveProfile, setEventSync, type Collections } from '@cycling-coach/db';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity } from '@cycling-coach/shared';
import { IntervalsError, UNSHARED_STATUS, type IntervalsIcu } from '../providers/intervals-icu';
import type { CalendarService } from './calendar';
import { IntervalsSync, manualRetryAt } from './intervals-sync';

let server: MongoMemoryServer;
let client: MongoClient;
let c: Collections;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = new MongoClient(server.getUri());
  await client.connect();
  const db = client.db('intervals_sync_test');
  await ensureIndexes(db);
  c = collections(db);
}, 120_000);

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

const U = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const NOW = new Date('2026-11-03T12:00:00Z');

beforeEach(async () => {
  await Promise.all([c.integrations.deleteMany({}), c.profiles.deleteMany({}), c.activities.deleteMany({}), c.removedRides.deleteMany({})]);
  await saveProfile(c, U, { ftpZwift: 250, weightKg: 70, weightSource: 'manual', timezone: 'UTC' }, NOW);
  // An athlete who has synced before: history imported, athlete record fresh.
  await c.integrations.insertOne({
    userId: U,
    provider: 'intervals_icu',
    lastSyncAt: new Date('2026-11-03T11:00:00Z'),
    lastFullSyncAt: new Date('2026-10-01T00:00:00Z'),
    athlete: { athleteId: 'i1', ftp: 250, at: new Date('2026-11-03T11:50:00Z') },
    curvesAt: NOW,
    updatedAt: NOW,
  });
});

/** intervals.icu with nothing new on it. */
const quiet = () => ({
  listEvents: vi.fn(async () => []),
  listRides: vi.fn(async () => ({ rides: [] as Activity[], hidden: [] as string[] })),
  wellness: vi.fn(async () => []),
  powerCurves: vi.fn(async () => []),
  athlete: vi.fn(async () => ({ athleteId: 'i1', ftp: 260 })),
});

function syncWith(icu: Partial<Record<keyof IntervalsIcu, unknown>> | null, jobs = { full: vi.fn(), delta: vi.fn() }) {
  const integrations = { intervalsFor: async () => icu as IntervalsIcu | null };
  return new IntervalsSync(c, integrations, {} as unknown as CalendarService, jobs, () => NOW);
}

describe('manual sync limits (DECISIONS #75)', () => {
  const MIN = 60_000;
  it('waits out the limit after a finished run', () => {
    expect(manualRetryAt('2026-11-03T11:58:00Z', 5 * MIN, NOW)).toEqual(new Date('2026-11-03T12:03:00Z'));
  });
  it('allows a run once the limit has passed', () => {
    expect(manualRetryAt('2026-11-03T11:55:00Z', 5 * MIN, NOW)).toBeNull();
  });
  it('allows a run with no limit, or with nothing finished yet', () => {
    expect(manualRetryAt('2026-11-03T11:59:00Z', undefined, NOW)).toBeNull();
    expect(manualRetryAt(undefined, 5 * MIN, NOW)).toBeNull();
  });
});

describe('a rejected key or token (DECISIONS #64)', () => {
  const rejected = () => ({ ...quiet(), listEvents: vi.fn(async () => Promise.reject(new IntervalsError('intervals.icu rejected the connection', 401))) });

  it('shows as an error even after years of good syncs', async () => {
    const sync = syncWith(rejected());
    await expect(sync.run(U)).rejects.toThrow('rejected');
    expect(await sync.status(U)).toMatchObject({ status: 'error', lastError: 'intervals.icu rejected the connection' });
  });

  it('a passing failure does not', async () => {
    const sync = syncWith({ ...quiet(), listEvents: vi.fn(async () => Promise.reject(new IntervalsError('intervals.icu error 503', 503))) });
    await expect(sync.run(U)).rejects.toThrow('503');
    expect((await sync.status(U)).status).toBe('connected');
  });

  it('a successful sync clears it', async () => {
    await syncWith(rejected()).run(U).catch(() => {});
    const sync = syncWith(quiet());
    await sync.run(U);
    const status = await sync.status(U);
    expect(status.status).toBe('connected');
    expect(status.lastError).toBeUndefined();
  });

  it('new credentials clear it at once, and leave other errors alone', async () => {
    const sync = syncWith(rejected());
    await sync.run(U).catch(() => {});
    await sync.clearRejection(U);
    expect(await sync.status(U)).toMatchObject({ status: 'connected' });

    await c.integrations.updateOne({ userId: U }, { $set: { lastError: 'intervals.icu error 503', lastErrorStatus: 503 } });
    await sync.clearRejection(U);
    expect((await sync.status(U)).lastError).toBe('intervals.icu error 503');
  });
});

describe('the athlete record (DECISIONS #64)', () => {
  it('is re-read when marked stale, however recent it is, and then only hourly', async () => {
    const icu = quiet();
    const sync = syncWith(icu);
    await sync.run(U);
    expect(icu.athlete).not.toHaveBeenCalled();

    await sync.markAthleteStale(U);
    await sync.run(U);
    expect(icu.athlete).toHaveBeenCalledTimes(1);
    expect((await sync.status(U)).ftp).toBe(260);

    await sync.run(U);
    expect(icu.athlete).toHaveBeenCalledTimes(1);
  });
});

describe('rides the sync must leave alone (DECISIONS #71)', () => {
  const ride = (id: string, over: Partial<Activity> = {}): Activity => ({ id, name: 'Ride', type: 'Ride', startLocal: '2026-11-02T09:00:00', distanceM: 1000, movingSec: 3600, elapsedSec: 3600, ...over });
  const ids = async () => (await listActivities(c, U, '2026-10-01', '2026-11-03')).map((a) => a.id).sort();

  it('never touches another source’s rides', async () => {
    await saveActivities(c, U, [ride('garmin:1', { provider: 'garmin' })], NOW);
    const icu = { ...quiet(), activityDetail: vi.fn() };
    await syncWith(icu).run(U);
    expect(await ids()).toEqual(['garmin:1']);
    expect(icu.activityDetail).not.toHaveBeenCalled();
  });

  it('still removes a ride deleted from intervals.icu', async () => {
    await saveActivities(c, U, [ride('i1')], NOW);
    await syncWith({ ...quiet(), activityDetail: vi.fn() }).run(U);
    expect(await ids()).toEqual([]);
  });

  it('keeps a stored ride intervals.icu has started to hide', async () => {
    await saveActivities(c, U, [ride('i1')], NOW);
    const activityDetail = vi.fn(async () => Promise.reject(new IntervalsError('hidden', UNSHARED_STATUS)));
    await syncWith({ ...quiet(), listRides: vi.fn(async () => ({ rides: [], hidden: ['i1'] })), activityDetail }).run(U);
    expect(await ids()).toEqual(['i1']);
  });

  it('stops fetching detail for a hidden ride, without deleting it', async () => {
    await saveActivities(c, U, [ride('i1')], NOW);
    const activityDetail = vi.fn(async () => Promise.reject(new IntervalsError('hidden', UNSHARED_STATUS)));
    await syncWith({ ...quiet(), listRides: vi.fn(async () => ({ rides: [], hidden: ['i1'] })), activityDetail }).run(U);
    expect(await ids()).toEqual(['i1']);
    expect((await c.activities.findOne({ userId: U, id: 'i1' }))?.detailAt).toEqual(NOW);
  });

  it('never writes a ride the athlete removed, though intervals.icu still lists it (DECISIONS #121)', async () => {
    await markRidesRemoved(c, U, ['i2'], NOW);
    const listRides = vi.fn(async () => ({ rides: [ride('i1'), ride('i2', { startLocal: '2026-11-02T09:01:00' })], hidden: [] as string[] }));
    const activityDetail = vi.fn(async () => Promise.reject(new IntervalsError('hidden', UNSHARED_STATUS)));
    await syncWith({ ...quiet(), listRides, activityDetail }).run(U);
    expect(await ids()).toEqual(['i1']);
    expect(activityDetail).not.toHaveBeenCalledWith('i2');
  });
});

describe('a full import after disconnecting', () => {
  it('stops instead of retrying forever, and keeps its place for a reconnect', async () => {
    const fullSync = { status: 'running', phase: 'activities', done: 3, total: 0, rides: 12, startedAt: NOW.toISOString(), cursor: '2026-01-01' } as const;
    await c.integrations.updateOne({ userId: U }, { $set: { fullSync } });
    expect(await syncWith(null).fullRun(U)).toBeNull();
    expect((await c.integrations.findOne({ userId: U }))?.fullSync).toMatchObject({ status: 'running', cursor: '2026-01-01', done: 3 });
  });
});

describe('an event’s goal follows it from intervals.icu (DECISIONS #100)', () => {
  const linked = async (date: string) => {
    await Promise.all([c.calendarEvents.deleteMany({}), c.goals.deleteMany({})]);
    const e = await createEvent(c, U, { date, kind: 'race', type: 'race', platform: 'garmin', title: 'Made-up Road Race', priority: 'B', tentative: false }, { source: 'manual' }, NOW);
    await setEventSync(c, U, e.id, { intervals: { eventId: 77, remoteUpdated: '2026-11-01T00:00:00Z' } }, NOW);
    await createGoal(c, U, { horizon: 'long', title: 'Made-up Road Race', event: true, targetDate: date, eventId: e.id, weight: 'important', done: false, primary: false }, NOW);
    return e.id;
  };
  /** As the client hands it over, already mapped (`mapRemoteEvent`). */
  const remote = (date: string) => ({ id: 77, date, kind: 'race', platform: 'garmin', priority: 'B', name: 'Made-up Road Race', updated: '2026-11-03T11:59:00Z' });

  it('moves with an event moved there', async () => {
    const id = await linked('2026-11-15');
    await syncWith({ ...quiet(), listEvents: vi.fn(async () => [remote('2026-11-22')]) }).run(U);
    expect((await getEvent(c, U, id))!.date).toBe('2026-11-22');
    expect((await c.goals.findOne({ userId: U }))!.targetDate).toBe('2026-11-22');
  });

  it('stays, unlinked, when the event is deleted there', async () => {
    const id = await linked('2026-11-15');
    await syncWith(quiet()).run(U);
    expect(await getEvent(c, U, id)).toBeNull();
    const goal = await c.goals.findOne({ userId: U });
    expect(goal).toMatchObject({ title: 'Made-up Road Race', targetDate: '2026-11-15' });
    expect(goal!.eventId).toBeUndefined();
  });
});
