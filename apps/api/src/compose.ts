import { CoachEngine, defaultRouter, FoodAi, type RouterSource } from '@cycling-coach/coach';
import {
  aiSpendByTier,
  aiSpendSince,
  archiveWorkout,
  collections,
  type Collections,
  createMongo,
  deleteGoal,
  getEvent,
  ensureIndexes,
  getProfile,
  getProposalDoc,
  getWorkout,
  listEvents,
  listTimeOff,
  listFeedback,
  listGoals,
  listMemories,
  listPowerBests,
  listWorkouts,
  migrate,
  getUserName,
  ownerUserId,
  saveProfile,
  savePowerBest,
  toProposal,
  createEventSearch,
  deleteEventSearch,
  listEventSearches,
  saveActivities,
  deleteActivities,
  removedRideIds,
  deleteUserData,
  forgetContexts,
  removeRideReferences,
  rideBikesFor,
  rideIdsFrom,
  clearOutlook,
  getOutlook,
  revertOutlook,
  setOutlook,
} from '@cycling-coach/db';
import { addDays, sessionRideIds, todayIn, visibleMemories } from '@cycling-coach/core';
import type { Activity, IntegrationStatus, ZwiftStatus } from '@cycling-coach/shared';
import type { Db } from 'mongodb';
import { createApp, type AppServices } from './app';
import { authConfig, createAuth, type Auth, type AuthExtension } from './auth';
import type { Env } from './lib/env';
import { allowSpend, type SpendGuard } from './lib/spend';
import { envCredentials, envFeatures, IntegrationResolver, memoOwner, type CredentialSource, type FeatureSource } from './integrations';
import { ensureJobs, ensureUserJobs, JOB, JobRunner, registerJobs, type JobDeps } from './jobs';
import { buildDashboard, withProgress } from './services/athlete';
import { CalendarService } from './services/calendar';
import { addGoal, changeGoal } from './services/goals';
import { EnergyService } from './services/energy';
import { FeedbackService } from './services/feedback';
import { FoodService } from './services/food';
import { RecipeShareService } from './services/recipe-share';
import { StaplesService } from './services/food-staples';
import { FoodAiService } from './services/food-ai';
import { MemoryService } from './services/memory';
import { OpenFoodFacts } from './providers/openfoodfacts';
import { photoStoreFromEnv } from './providers/storage/s3';
import { UsdaClient } from './providers/usda';
import { getThreadView, listThreadSummaries, sendMessage, startThread, type CoachContext, type CoachDeps, type CoachHiddenProviders, type OtherRideSource, type SkipIntervalsReadiness } from './services/coach';
import { CoachFoodService } from './services/coach-food';
import { IntervalsSync, manualRetryAt } from './services/intervals-sync';
import { clearContexts } from './services/coach-forget';
import { MATCH_DAYS, removeRide, settleRides } from './services/rides';
import { addBike, changeBike, chooseRideBike, equipment as equipmentStatus, markWaxed, removeBike } from './services/equipment';
import { TrainingData } from './services/training-data';
import { weightHistory } from './services/weight';
import { ZwiftSync } from './services/zwift-sync';
import { ZwiftPublic } from './providers/zwift';
import { ZwiftRouteData } from './providers/zwift/route-data';
import { ZwiftEventsService } from './services/zwift-events';
import { ZwiftRouteCourses } from './services/zwift-route-course';
import { applyProposal, dismissProposal } from './services/proposals';
import { OnboardingService } from './services/onboarding';

/** What `createCore` hands the credential and feature factories. */
export interface CoreContext {
  c: Collections;
  /** The database itself, for a deployment's own collections (DECISIONS #60). */
  db: Db;
  env: Env;
  /** The self-host owner (OWNER_EMAIL, else the oldest account); the hosted version ignores it. */
  ownerId: () => Promise<string | null>;
}

/**
 * The seams a deployment plugs into (DECISIONS #57). Every one has a self-host default, so the
 * open-source server passes only `env`.
 */
export interface CoreOptions {
  env: Env;
  /** Per-athlete integration credentials. Default: the env vars, for the owner account only (#53). */
  credentials?: (ctx: CoreContext) => CredentialSource;
  /** What each account may use. Default: everything for the owner (#54). */
  features?: (ctx: CoreContext) => FeatureSource;
  /** Better Auth additions: open sign-up, plugins (verification, reset), options. */
  auth?: AuthExtension;
  /** Asked before every Claude call. Default: never refuses. */
  spendGuard?: SpendGuard;
  /** Which model does what, asked per turn. Default: `DEFAULT_ROUTER` (DECISIONS #69). */
  router?: (ctx: CoreContext) => RouterSource;
  /** More for the coach to know each turn. Default: nothing (DECISIONS #72). */
  coachContext?: CoachContext;
  /** True for an athlete whose readiness the deployment sends itself, so intervals.icu's isn't sent too. Default: never (DECISIONS #103). */
  skipIntervalsReadiness?: SkipIntervalsReadiness;
  /** Whether an athlete has a ride source of this deployment's own connected. Default: none (DECISIONS #90). */
  otherRideSource?: OtherRideSource;
  /** Ride sources the coach mustn't read for an athlete, though they stay on show. Default: none (DECISIONS #92). */
  coachHiddenProviders?: CoachHiddenProviders;
  /** How often each athlete's intervals.icu delta runs. Default 15 min; less with webhooks (DECISIONS #64). */
  intervalsSyncEveryMs?: number | undefined;
  /** How soon an athlete can repeat "Sync now" and "Full sync". Default: no limit (DECISIONS #75). */
  intervalsManualLimits?: { syncMs: number; fullSyncMs: number } | undefined;
  /** Another intervals.icu, for a local stand-in. */
  intervalsBaseUrl?: string | undefined;
  now?: () => Date;
}

export interface Core {
  env: Env;
  c: Collections;
  db: Db;
  auth: Auth;
  /** The API (no SPA): mount more routes beside it, then serve it. */
  app: ReturnType<typeof createApp>;
  services: AppServices;
  integrations: IntegrationResolver;
  jobs: JobRunner;
  /** Create any missing jobs and run the job loop in this process (DECISIONS #56). */
  startJobs(): Promise<void>;
  /**
   * After a user's credentials were stored, changed or removed (DECISIONS #60): drop their cached
   * clients here, schedule or remove their jobs, and sync intervals.icu now when it's connected (a
   * first sync starts the full import). Works from any process — jobs are database documents.
   */
  credentialsChanged(userId: string): Promise<{ intervals: boolean; zwift: boolean }>;
  /**
   * intervals.icu says something changed for this athlete (a webhook): sync them shortly. Nothing from
   * the notification is trusted; the sync reads what's there. `settings` also re-reads the athlete
   * record, for FTP (DECISIONS #64).
   */
  intervalsChanged(userId: string, opts?: { settings?: boolean }): Promise<void>;
  /** Rides from a source of the deployment's own (DECISIONS #71). */
  rides: {
    /** Store rides. Each needs a `provider` and an id starting `<provider>:`; a known id is replaced. */
    save(userId: string, rides: readonly Activity[]): Promise<void>;
    remove(userId: string, ids: readonly string[]): Promise<void>;
    /** After saving: drop what intervals.icu also has, then tick off sessions. */
    settle(userId: string): Promise<void>;
    /** Delete all of one source's rides, and what points at them. */
    purge(userId: string, provider: string): Promise<void>;
  };
  /** Taking a source's data back from the coach (DECISIONS #93). */
  coach: {
    /** Old chats are never sent again: each one's next turn starts with nothing older and no recap. */
    forgetContexts(userId: string): Promise<void>;
    /** After `forgetContexts`: remove what only Claude saw from stored chats. The athlete's and coach's words stay. */
    clearContexts(userId: string, rule: { marker: string; note: string }): Promise<void>;
  };
  /** Closing an athlete's account (DECISIONS #95). */
  account: {
    /**
     * Stop their jobs and delete everything of theirs: the database and their photos. Safe to repeat,
     * which the caller should do once running work has ended: `jobs.remove` doesn't stop a job in
     * progress. Their sign-in is the caller's, and so is anything held outside the core.
     */
    deleteData(userId: string): Promise<void>;
  };
  /** Hand back job leases and close the database. */
  close(): Promise<void>;
}

/** A ride fires several webhooks about a minute apart; this makes each burst one or two syncs. */
const WEBHOOK_DEBOUNCE_MS = 60_000;
/** A failed push retries at this pace at the slowest, however slow the poll (DECISIONS #75). */
const PUSH_RETRY_MS = 2 * 60 * 60_000;

/** Self-host: INTERVALS_ICU_KEY and ZWIFT_* belong to the owner account. */
function selfHostCredentials({ env, ownerId }: CoreContext): CredentialSource {
  return envCredentials({
    intervalsKey: env.INTERVALS_ICU_KEY,
    intervalsAthleteId: env.INTERVALS_ICU_ATHLETE_ID,
    zwiftUsername: env.ZWIFT_USERNAME,
    zwiftPassword: env.ZWIFT_PASSWORD,
    ownerId,
  });
}

/**
 * The composition root (DECISIONS #57): connects the database, builds auth, integrations, services,
 * the job schedule and the API. `server.ts` (HTTP + SPA) and `worker.ts` (jobs only) are thin
 * callers, and the hosted version calls it with its own credentials, features, auth and spend guard.
 *
 * Optional integrations degrade instead of crashing the boot: without a Claude key the coach says
 * it's offline; an athlete without intervals.icu has no training data and their syncs answer 503.
 * Integration clients are per athlete (#53), and every Zwift request shares one gate and one
 * cross-process lock (#29, #56).
 */
export async function createCore(opts: CoreOptions): Promise<Core> {
  const env = opts.env;
  const now = opts.now ?? (() => new Date());
  const spendGuard = opts.spendGuard ?? allowSpend;

  const mongo = createMongo(env.MONGO_DB_URI, env.MONGO_DB_NAME);
  await mongo.client.connect();
  await ensureIndexes(mongo.db);
  await migrate(mongo.db);
  const c = collections(mongo.db);
  const memories = new MemoryService(c, now);
  const auth = createAuth(mongo, env, opts.auth);

  /**
   * Optional integrations degrade instead of crashing the boot: without a Claude key the coach says
   * it's offline; an athlete without intervals.icu has no training data and their syncs answer 503.
   *
   * Integration clients are per athlete (DECISIONS #53). Self-host: the env credentials belong to the
   * owner account (OWNER_EMAIL, else the oldest account) and nobody else. Every Zwift request — the
   * zFTP sync, the public feed, "Get more events", the route table — shares the resolver's one Zwift
   * gate: one at a time, 2 s apart (DECISIONS #29).
   */
  const ownerId = memoOwner(() => ownerUserId(c, env.OWNER_EMAIL));
  const ctx: CoreContext = { c, db: mongo.db, env, ownerId };
  const integrations = new IntegrationResolver(opts.credentials ? opts.credentials(ctx) : selfHostCredentials(ctx), { intervalsBaseUrl: opts.intervalsBaseUrl });
  const features = opts.features ? opts.features(ctx) : envFeatures(ownerId);
  if (!opts.credentials) {
    if (!env.INTERVALS_ICU_KEY) console.warn('INTERVALS_ICU_KEY not set — no training data; the coach will say so.');
    if (!env.ZWIFT_USERNAME || !env.ZWIFT_PASSWORD) console.warn('ZWIFT_USERNAME/ZWIFT_PASSWORD not set — zFTP is entered by hand.');
  }

  const router = opts.router ? opts.router(ctx) : defaultRouter;
  const engine = env.CLAUDE_API_KEY ? new CoachEngine({ apiKey: env.CLAUDE_API_KEY, router }) : null;
  if (!engine) console.warn('CLAUDE_API_KEY not set — the coach will report itself offline.');


  /** Shown as the .zwo author in Zwift. */
  const authorName = async (userId: string) => (await getUserName(c, userId)) || 'Cycling Coach';

  /** Rides, wellness and curves as synced from intervals.icu (DECISIONS #49) — what every screen reads. */
  const training = new TrainingData(c, integrations, now);
  /** Zwift race routes, for accounts with the Zwift feature (DECISIONS #102). */
  const routeData = new ZwiftRouteData();
  const routeCourses = new ZwiftRouteCourses(c, routeData, features, now);
  const calendar = new CalendarService(
    c,
    integrations,
    authorName,
    now,
    (userId) => jobs.kickSoon(JOB.delta, userId, PUSH_RETRY_MS),
    routeCourses,
  );
  const feedback = new FeedbackService(c, training, now);
  const onboarding = new OnboardingService(c, calendar, now);
  const photos = photoStoreFromEnv(env);
  const food = new FoodService(c, now, photos);
  const recipeShares = new RecipeShareService(c, env.APP_URL, now);
  const energy = new EnergyService(c, training, now);
  /** USDA works without a key on its shared DEMO_KEY (30 requests an hour) — enough for the odd staple. */
  const staples = new StaplesService(c, new UsdaClient(env.USDA_FDC_API_KEY || 'DEMO_KEY'), now);
  /** Labels and logging phrases go to the router's small model, never the coach's models. */
  const foodAi = new FoodAiService(
    c,
    env.CLAUDE_API_KEY ? new FoodAi({ apiKey: env.CLAUDE_API_KEY, router }) : null,
    photos,
    new OpenFoodFacts(),
    (userId) => food.library(userId),
    async (userId) => (await getProfile(c, userId))?.timezone ?? 'UTC',
    now,
    spendGuard,
    { searchStaples: (q, source) => staples.search(q, source), stapleDetail: (source, ref) => staples.detail(source, ref) },
  );
  if (!photos) console.warn('S3_* not set — food label photos are read but not kept.');
  void staples.imported().then((n) => {
    if (!n) console.warn('Canadian Nutrient File not imported — staples search is empty. Run: pnpm food:import-cnf');
  });
  /** The job schedule and the cross-process locks (DECISIONS #56). Registered below, started at the end. */
  const jobs = new JobRunner(c, { concurrency: env.JOBS_CONCURRENCY, now });
  /** Every Zwift caller holds this, so only one process ever talks to Zwift at a time. */
  const zwiftLock = <T>(fn: () => Promise<T>) => jobs.withLock('zwift', fn);
  const sync = new IntervalsSync(
    c,
    integrations,
    calendar,
    { full: (userId) => jobs.trigger(JOB.full, userId), delta: (userId) => jobs.trigger(JOB.delta, userId) },
    now,
    routeData,
  );
  const zwiftSync = new ZwiftSync(c, integrations, zwiftLock);
  const zwiftEvents = new ZwiftEventsService(c, new ZwiftPublic({ gate: integrations.zwiftGate }), integrations, now, { daily: env.ZWIFT_DAILY_EVENTS }, undefined, zwiftLock);
  const jobDeps: JobDeps = { c, sync, zwiftSync, zwiftEvents, deltaEveryMs: opts.intervalsSyncEveryMs, zwiftDailyEvents: env.ZWIFT_DAILY_EVENTS, now };
  registerJobs(jobs, jobDeps);
  const coachFood = new CoachFoodService(
    c,
    food,
    { searchStaples: (q, source) => staples.search(q, source), stapleDetail: (source, ref) => staples.detail(source, ref) },
    env.CLAUDE_API_KEY ? new FoodAi({ apiKey: env.CLAUDE_API_KEY, router }) : null,
    now,
  );
  const coach: CoachDeps = {
    c,
    engine,
    training,
    intervalsConnected: (userId) => sync.connected(userId),
    events: zwiftEvents,
    spendGuard,
    ...(opts.coachContext ? { coachContext: opts.coachContext } : {}),
    ...(opts.skipIntervalsReadiness ? { skipIntervalsReadiness: opts.skipIntervalsReadiness } : {}),
    ...(opts.otherRideSource ? { otherRideSource: opts.otherRideSource } : {}),
    ...(opts.coachHiddenProviders ? { coachHiddenProviders: opts.coachHiddenProviders } : {}),
    food: { food, energy, coachFood },
    now,
  };

  /** Today's CTL for fitness goals, from the synced wellness. */
  async function ctlToday(userId: string, timezone: string) {
    return (await training.fitnessOn(userId, todayIn(timezone, now())))?.ctl;
  }

  const startOfMonthUtc = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

  /** intervals.icu status from our sync bookkeeping — no live call (DECISIONS #49). */
  const intervalsStatus = (userId: string): Promise<IntegrationStatus> => sync.status(userId);

  const services: AppServices = {
    features: (userId) => features.forUser(userId),

    onboarding: {
      onboarded: (userId) => onboarding.onboarded(userId),
      state: (userId) => onboarding.state(userId),
      saveFitness: (userId, input) => onboarding.saveFitness(userId, input),
      saveBody: (userId, input) => onboarding.saveBody(userId, input),
      saveGoals: (userId, input) => onboarding.saveGoals(userId, input),
      setStep: (userId, step) => onboarding.setStep(userId, step),
      finish: (userId) => onboarding.finish(userId),
    },

    dashboard: async (userId) => {
      const status = await intervalsStatus(userId);
      return buildDashboard(
        c,
        userId,
        status,
        async (date) => (await training.fitnessOn(userId, date).catch(() => undefined)) ?? undefined,
        now(),
      );
    },

    usage: async (userId) => {
      const from = startOfMonthUtc(now());
      const [spend, tiers, decision, models, buildModel] = await Promise.all([
        aiSpendSince(c, userId, from),
        aiSpendByTier(c, userId, from),
        spendGuard(userId, 'coach'),
        router(),
        engine?.buildModel() ?? null,
      ]);
      return {
        monthToDateUsd: spend.costUsd,
        chatUsd: tiers.chatUsd,
        buildUsd: tiers.buildUsd,
        calls: spend.calls,
        model: models.chat.model,
        // Null when this athlete can't use it, so the app doesn't offer what won't happen.
        buildModel: decision.allow && decision.build !== false ? buildModel : null,
      };
    },

    profile: {
      get: async (userId) => {
        const profile = await getProfile(c, userId);
        if (!profile) return null;
        const [powerBests, goals, notes, ctl] = await Promise.all([
          listPowerBests(c, userId),
          listGoals(c, userId),
          listMemories(c, userId),
          ctlToday(userId, profile.timezone),
        ]);
        return {
          profile,
          powerBests,
          goals: withProgress(goals, profile, powerBests, ctl),
          memories: visibleMemories(notes, todayIn(profile.timezone, now())),
        };
      },
      save: async (userId, profile) => {
        // A synced weight belongs to intervals.icu; the form can't overwrite it.
        const current = await getProfile(c, userId);
        const synced = current?.weightSource === 'intervals.icu';
        await saveProfile(
          c,
          userId,
          synced
            ? { ...profile, weightKg: current.weightKg, weightSource: 'intervals.icu', ...(current.weightLatest ? { weightLatest: current.weightLatest } : {}) }
            : { ...profile, weightSource: 'manual' },
          now(),
        );
      },
      savePowerBests: async (userId, bests) => {
        for (const b of bests) await savePowerBest(c, userId, b, now());
      },
    },

    weight: {
      // From the synced wellness; no history is an empty chart.
      history: async (userId) => {
        const profile = await getProfile(c, userId);
        if (!profile) return { points: [] };
        return weightHistory(training, userId, todayIn(profile.timezone, now()));
      },
    },

    goals: {
      create: (userId, input) => addGoal(c, userId, input, now()),
      update: (userId, id, input) => changeGoal(c, userId, id, input),
      remove: (userId, id) => deleteGoal(c, userId, id),
    },

    outlook: {
      get: (userId) => getOutlook(c, userId),
      set: async (userId, text) => (await setOutlook(c, userId, text, 'user', now())).outlook,
      clear: (userId) => clearOutlook(c, userId),
      revert: (userId, { from, to }) => revertOutlook(c, userId, from, to, now()),
    },
    memories: {
      create: (userId, input) => memories.create(userId, input, 'user'),
      update: (userId, id, patch) => memories.update(userId, id, patch),
      remove: (userId, id) => memories.remove(userId, id),
      restore: (userId, id) => memories.restore(userId, id),
      review: (userId, id) => memories.review(userId, id),
      revert: (userId, id, input) => memories.revert(userId, id, input),
    },

    workouts: {
      list: (userId) => listWorkouts(c, userId),
      get: (userId, id) => getWorkout(c, userId, id),
      archive: (userId, id) => archiveWorkout(c, userId, id, now()),
    },

    calendar: {
      list: async (userId, from, to) => {
        const [events, ratings] = await Promise.all([listEvents(c, userId, from, to), listFeedback(c, userId, { from, to })]);
        const rides = await training.activities(userId, from, to);
        const bikes = await rideBikesFor(c, userId, rides.map((a) => a.id));
        const completedBy = new Map(events.flatMap((e) => sessionRideIds(e).map((rideId) => [rideId, e.id] as const)));
        return {
          events,
          activities: rides.map((a) => ({ ...a, matchedEventId: completedBy.get(a.id), ...(bikes.has(a.id) ? { bikeId: bikes.get(a.id) } : {}) })),
          feedback: ratings,
        };
      },
      create: (userId, input) => calendar.create(userId, input, { source: 'manual' }),
      patch: (userId, id, patch) => calendar.patch(userId, id, patch),
      remove: (userId, id, opts) => calendar.remove(userId, id, opts),
      resync: async (userId, id) => {
        const event = await getEvent(c, userId, id);
        return event ? calendar.push(userId, event) : null;
      },
      unlinkRide: (userId, id) => calendar.unlinkRide(userId, id),
      addRide: (userId, id, activityId) => calendar.addRide(userId, id, activityId),
      removeRide: (userId, id, activityId) => calendar.removeRide(userId, id, activityId),
      course: (userId, id) => calendar.course(userId, id),
      putCourse: (userId, id, input) => calendar.putCourse(userId, id, input),
      removeCourse: (userId, id) => calendar.removeCourse(userId, id),
      result: (userId, id) => feedback.result(userId, id),
    },

    timeOff: {
      list: (userId, from, to) => listTimeOff(c, userId, from, to),
      create: (userId, input) => calendar.addTimeOff(userId, input, { source: 'manual' }),
      patch: (userId, id, patch) => calendar.patchTimeOff(userId, id, patch),
      remove: (userId, id) => calendar.removeTimeOff(userId, id),
    },

    equipment: {
      list: async (userId) => {
        const profile = await getProfile(c, userId);
        return equipmentStatus(c, userId, todayIn(profile?.timezone ?? 'UTC', now()));
      },
      create: (userId, input) => addBike(c, userId, input, now()),
      update: (userId, id, patch) => changeBike(c, userId, id, patch, now()),
      remove: (userId, id) => removeBike(c, userId, id, now()),
      waxed: (userId, id, at) => markWaxed(c, userId, id, at, now()),
      setRideBike: (userId, activityId, bikeId) => chooseRideBike(c, userId, activityId, bikeId, now()),
    },

    rides: {
      remove: (userId, activityId) => removeRide(c, userId, activityId, now()),
    },

    feedback: {
      save: (userId, input) => feedback.save(userId, input),
    },

    threads: {
      list: (userId, limit) => listThreadSummaries(c, userId, limit),
      create: (userId) => startThread(coach, userId),
      check: async (userId) => {
        const decision = await spendGuard(userId, 'coach');
        return decision.allow ? null : { message: decision.message, ...(decision.action ? { action: decision.action } : {}) };
      },
      view: (userId, id) => getThreadView(coach, userId, id),
      send: (userId, id, input, signal) => sendMessage(coach, userId, id, input, signal),
    },

    public: {
      recipe: (token) => recipeShares.publicView(token),
    },

    coachFood: {
      ideas: (userId, id) => coachFood.ideas(userId, id),
      fixIdeaIngredient: (userId, id, fix) => coachFood.fixIdeaIngredient(userId, id, fix),
      get: (userId, id) => coachFood.get(userId, id),
      patch: (userId, id, patch) => coachFood.patch(userId, id, patch),
      save: (userId, id) => coachFood.save(userId, id),
      saveEdited: (userId, id, input) => coachFood.saveEdited(userId, id, input),
      log: (userId, id, input) => coachFood.log(userId, id, input),
    },

    proposals: {
      get: async (userId, id) => {
        const doc = await getProposalDoc(c, userId, id);
        return doc ? toProposal(doc) : null;
      },
      apply: (userId, id, indexes) => applyProposal(c, calendar, userId, id, indexes, now()),
      dismiss: (userId, id, indexes) => dismissProposal(c, userId, id, indexes),
    },

    intervals: {
      status: intervalsStatus,
      retryAt: (status, kind) =>
        kind === 'sync'
          ? manualRetryAt(status.lastSyncAt, opts.intervalsManualLimits?.syncMs, now())
          : manualRetryAt(status.lastFullSyncAt, opts.intervalsManualLimits?.fullSyncMs, now()),
      // "Sync now" holds the athlete's delta-job lease: never beside a scheduled run in any process.
      sync: (userId) => jobs.runNow(JOB.delta, userId, () => sync.run(userId)),
      fullSync: (userId) => sync.startFullSync(userId),
    },

    events: {
      status: (userId) => zwiftEvents.status(userId),
      query: (userId, query) => zwiftEvents.query(userId, query),
      refresh: () => zwiftEvents.syncPublic(),
      extend: (userId) => zwiftEvents.extend(userId),
      refreshSignups: (userId) => zwiftEvents.refreshSignups(userId),
      searches: {
        list: (userId) => listEventSearches(c, userId),
        create: (userId, input) => createEventSearch(c, userId, input, now()),
        remove: (userId, id) => deleteEventSearch(c, userId, id),
      },
    },

    food: {
      library: (userId) => food.library(userId),
      createFood: (userId, input) => food.createFood(userId, input),
      updateFood: (userId, id, patch) => food.updateFood(userId, id, patch),
      archiveFood: (userId, id) => food.archiveFood(userId, id),
      createRecipe: (userId, input) => food.createRecipe(userId, input),
      updateRecipe: (userId, id, patch) => food.updateRecipe(userId, id, patch),
      archiveRecipe: (userId, id) => food.archiveRecipe(userId, id),
      recipe: (userId, id) => recipeShares.detail(userId, id),
      shareRecipe: (userId, id) => recipeShares.share(userId, id),
      unshareRecipe: (userId, id) => recipeShares.unshare(userId, id),
      createMeal: (userId, input) => food.createMeal(userId, input),
      updateMeal: (userId, id, patch) => food.updateMeal(userId, id, patch),
      archiveMeal: (userId, id) => food.archiveMeal(userId, id),
      listLog: (userId, from, to) => food.listLog(userId, from, to),
      log: (userId, entries) => food.log(userId, entries),
      patchEntry: (userId, id, patch) => food.patchEntry(userId, id, patch),
      deleteEntry: (userId, id) => food.deleteEntry(userId, id),
      copyEntry: (userId, id, to) => food.copyEntry(userId, id, to),
      saveSettings: (userId, settings) => food.saveSettings(userId, settings),
      markIntroSeen: (userId) => food.markIntroSeen(userId),
      searchStaples: (q, source) => staples.search(q, source),
      stapleDetail: (source, ref) => staples.detail(source, ref),
      readPhoto: (userId, input) => foodAi.readPhoto(userId, input),
      barcode: (userId, code) => foodAi.barcode(userId, code),
      imageUrls: (userId, id) => foodAi.imageUrls(userId, id),
      parse: (userId, input) => foodAi.parse(userId, input),
      recipeText: (userId, input) => foodAi.recipeText(userId, input),
      adjust: (userId, input) => foodAi.adjust(userId, input),
      logCalories: (userId, input) => food.logCalories(userId, input),
      logEstimate: (userId, input) => food.logEstimate(userId, input),
      editCalories: (userId, id, edit) => food.editCalories(userId, id, edit),
      entryPhotos: (userId, id) => food.entryPhotos(userId, id),
      estimate: (userId, input) => foodAi.estimate(userId, input),
      adjustEstimate: (userId, input) => foodAi.adjustEstimate(userId, input),
    },

    energy: {
      get: (userId) => energy.get(userId),
      patch: (userId, patch) => energy.patch(userId, patch),
      addScan: (userId, input) => energy.addScan(userId, input),
      updateScan: (userId, id, patch) => energy.updateScan(userId, id, patch),
      deleteScan: (userId, id) => energy.deleteScan(userId, id),
      budget: (userId, date) => energy.budget(userId, date),
      days: (userId, from, to) => energy.days(userId, from, to),
    },

    zwift: {
      status: (userId) => zwiftSync.status(userId),
      sync: async (userId): Promise<ZwiftStatus> => {
        // The failure is recorded and reported by status().
        await jobs.runNow(JOB.zwiftMetrics, userId, () => zwiftSync.run(userId, now(), { manual: true })).catch(() => {});
        return zwiftSync.status(userId);
      },
      routes: (userId) => routeCourses.options(userId),
    },
  };

  const app = createApp({ auth, authConfig: authConfig(opts.auth), env, services });

  return {
    env,
    c,
    db: mongo.db,
    auth,
    app,
    services,
    integrations,
    jobs,
    startJobs: async () => {
      await ensureJobs(jobs, jobDeps).catch((err: Error) => console.warn('jobs: ensure failed —', err.message));
      jobs.start();
    },
    credentialsChanged: async (userId) => {
      integrations.invalidate(userId);
      const connected = await ensureUserJobs(jobs, jobDeps, userId);
      if (connected.intervals) {
        await sync.clearRejection(userId);
        await jobs.kick(JOB.delta, userId);
      }
      return connected;
    },
    intervalsChanged: async (userId, { settings } = {}) => {
      if (settings) await sync.markAthleteStale(userId);
      await jobs.kickSoon(JOB.delta, userId, WEBHOOK_DEBOUNCE_MS);
    },
    rides: {
      save: async (userId, rides) => {
        const stray = rides.find((r) => !r.provider || !r.id.startsWith(`${r.provider}:`));
        if (stray) throw new Error(`Ride ${stray.id} needs a provider and an id starting with it`);
        const dropped = await removedRideIds(c, userId, rides.map((r) => r.id));
        await saveActivities(c, userId, rides.filter((r) => !dropped.has(r.id)), now());
      },
      remove: async (userId, ids) => {
        await deleteActivities(c, userId, ids.filter((id) => id.includes(':')));
      },
      settle: async (userId) => {
        const profile = await getProfile(c, userId);
        if (!profile) return;
        const today = todayIn(profile.timezone, now());
        await settleRides(c, userId, addDays(today, -MATCH_DAYS), today, now(), routeData);
      },
      purge: async (userId, provider) => {
        const ids = await rideIdsFrom(c, userId, provider);
        await removeRideReferences(c, userId, ids, now());
        await deleteActivities(c, userId, ids);
      },
    },
    coach: {
      forgetContexts: (userId) => forgetContexts(c, userId),
      clearContexts: (userId, rule) => clearContexts(c, userId, rule),
    },
    account: {
      deleteData: async (userId) => {
        await Promise.all([JOB.delta, JOB.full, JOB.zwiftMetrics].map((kind) => jobs.remove(kind, userId)));
        await deleteUserData(c, userId);
        // Last, and by prefix: with S3 down the data above is still gone, and a repeat needs no keys.
        await photos?.removeAll(userId);
      },
    },
    close: async () => {
      // Hand back leases so another process can pick the jobs up at once.
      await jobs.stop().catch(() => {});
      await mongo.client.close();
    },
  };
}

export type { CredentialSource, FeatureSource, IntegrationResolver } from './integrations';
export type { AuthExtension } from './auth';
export type { AiUse, SpendDecision, SpendGuard } from './lib/spend';
export type { CoachContext, CoachHiddenProviders, OtherRideSource, SkipIntervalsReadiness } from './services/coach';
export { JobRunner } from './jobs';
export { IntervalsError, IntervalsIcu } from './providers/intervals-icu';
export { serveSpa } from './lib/spa';
export { loadEnv, webOrigins, type Env } from './lib/env';
