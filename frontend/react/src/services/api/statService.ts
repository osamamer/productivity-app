import { apiFetch } from '../utils/apiFetch';
import {
    StatBootstrapResponse, StatDefinition, StatEntry, StatEntryStatus, StatSummary, StatInsights,
    StatFocusTimeEntry, CreateDefinitionRequest, RecordEntryRequest, UpdateDefinitionRequest,
    StatRecurringTaskDraft, StatWeeklyTaskSchedule, StatWeeklyTaskScheduleDraft, StatType, StatLinkedTasks,
} from '../../types/Stats';
import { TaskSeries } from '../../types/TaskSeries';
import { getAuthCacheScope, getAuthHeaders } from '../utils/authHeaders';
import { CachedResource, TtlCache } from '../cache/ttlCache';
import { invalidateResource, subscribeToResourceInvalidation } from '../cache/resourceInvalidation';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
const STATS_URL = `${API_BASE_URL}/api/v1/stats`;
const STAT_BOOTSTRAP_URL = `${STATS_URL}/bootstrap`;

// Definitions are invalidated after create/update/delete/reorder operations, so they
// do not need to expire while the user is simply moving around the app.
const STAT_DEFINITIONS_TTL_MS = 24 * 60 * 60 * 1000;
// Stat writes invalidate affected data explicitly, so current-period data can stay warm
// for the session instead of refetching every minute while the user changes selection.
const CURRENT_STAT_DATA_TTL_MS = 24 * 60 * 60 * 1000;
const HISTORICAL_STAT_ENTRIES_TTL_MS = 24 * 60 * 60 * 1000;
const DERIVED_STAT_DATA_TTL_MS = 24 * 60 * 60 * 1000;
const STAT_CACHE_MAX_ENTRIES = 100;

const entryCache = new TtlCache<StatEntry[]>({ ttlMs: HISTORICAL_STAT_ENTRIES_TTL_MS, maxEntries: STAT_CACHE_MAX_ENTRIES });
const entryRequests = new Map<string, Promise<StatEntry[]>>();
const focusTimeCache = new TtlCache<StatFocusTimeEntry[]>({ ttlMs: DERIVED_STAT_DATA_TTL_MS, maxEntries: STAT_CACHE_MAX_ENTRIES });
const focusTimeRequests = new Map<string, Promise<StatFocusTimeEntry[]>>();
const scheduledDatesCache = new CachedResource<string[]>({ ttlMs: DERIVED_STAT_DATA_TTL_MS, maxEntries: STAT_CACHE_MAX_ENTRIES });
const summaryCache = new TtlCache<StatSummary>({ ttlMs: DERIVED_STAT_DATA_TTL_MS, maxEntries: STAT_CACHE_MAX_ENTRIES });
const summaryRequests = new Map<string, Promise<StatSummary>>();
const insightsCache = new TtlCache<StatInsights>({ ttlMs: DERIVED_STAT_DATA_TTL_MS, maxEntries: STAT_CACHE_MAX_ENTRIES });
const insightsRequests = new Map<string, Promise<StatInsights>>();
const dailyEntriesCache = new CachedResource<StatEntry[]>({
    ttlMs: DERIVED_STAT_DATA_TTL_MS,
    maxEntries: STAT_CACHE_MAX_ENTRIES,
});
const definitionsCache = new TtlCache<StatDefinition[]>({ ttlMs: STAT_DEFINITIONS_TTL_MS, maxEntries: 10 });
const definitionsRequests = new Map<string, Promise<StatDefinition[]>>();
const lastMonthPrefetchRequests = new Map<string, Promise<void>>();
type OptimisticEntryOverride = {
    value: number | null;
    additionalValues?: Partial<Record<StatType, number>>;
    status: StatEntryStatus;
    sequence: number;
};

type OptimisticWrite = {
    sequence: number;
    previous: Map<string, OptimisticEntryOverride | undefined>;
};

const knownEntries = new Map<string, StatEntry>();
const optimisticEntryOverrides = new Map<string, OptimisticEntryOverride>();
let optimisticWriteSequence = 0;
let statCacheGeneration = 0;
let secretAccessGeneration = 0;
let secretStatsAccessToken: string | null = null;
let secretStatsAccessExpiresAt: number | null = null;
let secretStatsExpiryTimer: ReturnType<typeof setTimeout> | undefined;
let lockedSecretDefinitionIds = new Set<string>();

export function getStatAuthHeaders(): Record<string, string> {
    refreshSecretStatsAccess();
    const headers = getAuthHeaders();
    if (secretStatsAccessToken && secretStatsAccessExpiresAt && secretStatsAccessExpiresAt > Date.now()) {
        return { ...headers, 'X-Secret-Stats-Access': secretStatsAccessToken };
    }
    return headers;
}

function invalidateRecurringTaskResources(): void {
    invalidateResource('stats', 'stat-definition');
}

function definitionsCacheKey(): string {
    return `${getAuthCacheScope()}:definitions`;
}

function definitionCachePrefix(definitionId: string): string {
    return `${getAuthCacheScope()}:${definitionId}:`;
}

function entryCacheKey(definitionId: string, from: string, to: string): string {
    return `${getAuthCacheScope()}:${definitionId}:${from}:${to}`;
}

function summaryCacheKey(definitionId: string, from: string, to: string): string {
    return `${getAuthCacheScope()}:${definitionId}:${from}:${to}`;
}

function focusTimeCacheKey(definitionId: string, from: string, to: string): string {
    return `${getAuthCacheScope()}:focus-time:${definitionId}:${from}:${to}`;
}

function scheduledDatesCacheKey(definitionId: string, from: string, to: string): string {
    return `${getAuthCacheScope()}:scheduled-dates:${definitionId}:${from}:${to}`;
}

function insightsCacheKey(definitionId: string, from: string, to: string): string {
    return `${getAuthCacheScope()}:${definitionId}:${from}:${to}`;
}

function isCurrentOrFutureRange(to: string): boolean {
    const now = new Date();
    const today = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
    ].join('-');
    return to >= today;
}

function localDateString(date = new Date()): string {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
    ].join('-');
}

function shiftLocalDate(date: string, days: number): string {
    const shifted = new Date(`${date}T12:00:00`);
    shifted.setDate(shifted.getDate() + days);
    return localDateString(shifted);
}

export interface StatDateRange {
    from: string;
    to: string;
}

export function getLastMonthWindow(today = new Date()): StatDateRange {
    const fromDate = new Date(today);
    fromDate.setDate(fromDate.getDate() - 29);
    return {
        from: localDateString(fromDate),
        to: localDateString(today),
    };
}

function dailyEntriesCacheKey(date: string): string {
    return `${getAuthCacheScope()}:daily:${date}`;
}

function entryIdentity(definitionId: string, date: string): string {
    return `${getAuthCacheScope()}:${definitionId}:${date}`;
}

function rememberEntries(entries: StatEntry[]): void {
    entries.forEach(entry => knownEntries.set(entryIdentity(entry.statDefinitionId, entry.date), entry));
}

function cachedDefinition(systemKey: string): StatDefinition | undefined {
    return definitionsCache.get(definitionsCacheKey())
        ?.find(definition => definition.systemKey === systemKey);
}

function effectiveEntry(definitionId: string, date: string): StatEntry | null {
    const key = entryIdentity(definitionId, date);
    const override = optimisticEntryOverrides.get(key);
    if (override) {
        if (override.value === null) return null;
        const existing = knownEntries.get(key);
        return {
            ...(existing ?? {}),
            id: existing?.id ?? `optimistic-${definitionId}-${date}`,
            statDefinitionId: definitionId,
            statDefinition: existing?.statDefinition
                ?? definitionsCache.get(definitionsCacheKey())?.find(definition => definition.id === definitionId)
                ?? ({} as StatDefinition),
            date,
            value: override.value,
            additionalValues: override.additionalValues ?? existing?.additionalValues ?? {},
            status: override.status,
            userId: existing?.userId ?? '',
        };
    }
    return knownEntries.get(key) ?? null;
}

function applyOptimisticOverrides(
    entries: StatEntry[],
    from: string,
    to: string,
    definitionId?: string,
): StatEntry[] {
    rememberEntries(entries);
    const result = new Map(entries.map(entry => [entryIdentity(entry.statDefinitionId, entry.date), entry]));
    optimisticEntryOverrides.forEach((override, key) => {
        const parts = key.split(':');
        const date = parts.pop();
        const overrideDefinitionId = parts.pop();
        if (!date || !overrideDefinitionId || (definitionId && overrideDefinitionId !== definitionId)
            || date < from || date > to) return;

        if (override.value === null) {
            result.delete(key);
            return;
        }
        const existing = result.get(key) ?? effectiveEntry(overrideDefinitionId, date);
        result.set(key, {
            ...(existing ?? {}),
            id: existing?.id ?? `optimistic-${overrideDefinitionId}-${date}`,
            statDefinitionId: overrideDefinitionId,
            statDefinition: existing?.statDefinition
                ?? definitionsCache.get(definitionsCacheKey())?.find(item => item.id === overrideDefinitionId)
                ?? ({} as StatDefinition),
            date,
            value: override.value,
            additionalValues: override.additionalValues ?? existing?.additionalValues ?? {},
            status: override.status,
            userId: existing?.userId ?? '',
        });
    });
    return Array.from(result.values());
}

function setOptimisticOverride(
    key: string,
    value: number | null,
    status: StatEntryStatus,
    sequence: number,
    previous: Map<string, OptimisticEntryOverride | undefined>,
    additionalValues?: Partial<Record<StatType, number>>,
): void {
    if (!previous.has(key)) previous.set(key, optimisticEntryOverrides.get(key));
    optimisticEntryOverrides.set(key, { value, additionalValues, status, sequence });
}

function applyOptimisticRecord(req: RecordEntryRequest): OptimisticWrite {
    const sequence = ++optimisticWriteSequence;
    const previous = new Map<string, OptimisticEntryOverride | undefined>();
    const date = req.date ?? localDateString();
    const status = req.status ?? 'RECORDED';
    const value = status === 'NOT_PLANNED' ? 0 : req.value;
    const changedKey = entryIdentity(req.statDefinitionId, date);
    setOptimisticOverride(changedKey, value, status, sequence, previous, req.additionalValues);

    const definition = definitionsCache.get(definitionsCacheKey())
        ?.find(item => item.id === req.statDefinitionId);
    const systemKey = definition?.systemKey;
    if (systemKey === 'sleep_time' || systemKey === 'wake_up_time') {
        const sleepDate = systemKey === 'sleep_time'
            ? date
            : shiftLocalDate(date, -1);
        const wakeUpDate = shiftLocalDate(sleepDate, 1);
        const sleepDefinition = cachedDefinition('sleep_time');
        const wakeUpDefinition = cachedDefinition('wake_up_time');
        const durationDefinition = cachedDefinition('sleep_hours');
        if (sleepDefinition && wakeUpDefinition && durationDefinition) {
            const sleepEntry = effectiveEntry(sleepDefinition.id, sleepDate);
            const wakeUpEntry = effectiveEntry(wakeUpDefinition.id, wakeUpDate);
            const durationKey = entryIdentity(durationDefinition.id, wakeUpDate);
            if (sleepEntry && wakeUpEntry) {
                let durationMinutes = Math.round(wakeUpEntry.value) - Math.round(sleepEntry.value);
                if (durationMinutes <= 0) durationMinutes += 24 * 60;
                setOptimisticOverride(
                    durationKey, durationMinutes, 'RECORDED', sequence, previous,
                );
            }
        }
    }

    return { sequence, previous };
}

function clearOptimisticWrite(write: OptimisticWrite, rollback: boolean): void {
    write.previous.forEach((oldValue, key) => {
        const current = optimisticEntryOverrides.get(key);
        if (!current || current.sequence !== write.sequence) return;
        if (rollback && oldValue) optimisticEntryOverrides.set(key, oldValue);
        else if (rollback) optimisticEntryOverrides.delete(key);
        else optimisticEntryOverrides.delete(key);
    });
}

function invalidateEntryCache(definitionId?: string): void {
    statCacheGeneration += 1;
    if (!definitionId) {
        entryCache.clear();
        return;
    }

    entryCache.deleteMatching(key => key.startsWith(definitionCachePrefix(definitionId)));
}

function invalidateDefinitionsCache(): void {
    statCacheGeneration += 1;
    definitionsCache.delete(definitionsCacheKey());
    focusTimeCache.clear();
    focusTimeRequests.clear();
    scheduledDatesCache.clear();
    insightsCache.clear();
}

function invalidateSummaryCache(definitionId: string): void {
    statCacheGeneration += 1;
    summaryCache.deleteMatching(key => key.startsWith(definitionCachePrefix(definitionId)));
}

function invalidateInsightsCache(): void {
    statCacheGeneration += 1;
    insightsCache.clear();
}

function clearDataCaches(): void {
    statCacheGeneration += 1;
    entryCache.clear();
    focusTimeCache.clear();
    summaryCache.clear();
    insightsCache.clear();
    entryRequests.clear();
    focusTimeRequests.clear();
    scheduledDatesCache.clear();
    summaryRequests.clear();
    insightsRequests.clear();
    dailyEntriesCache.clear();
    lastMonthPrefetchRequests.clear();
}

function clearSecretStatsCaches(): void {
    secretAccessGeneration += 1;
    definitionsCache.delete(definitionsCacheKey());
    definitionsRequests.delete(definitionsCacheKey());
    lastMonthPrefetchRequests.clear();
    knownEntries.clear();
    optimisticEntryOverrides.clear();
    clearDataCaches();
}

function clearSecretStatsAccess(preserveHiddenIds: boolean, notify = true): void {
    if (secretStatsAccessToken) {
        void apiFetch(`${STATS_URL}/secret-access`, {
            method: 'DELETE',
            headers: { ...getAuthHeaders(), 'X-Secret-Stats-Access': secretStatsAccessToken },
        }).catch(() => undefined);
    }
    if (secretStatsExpiryTimer !== undefined) clearTimeout(secretStatsExpiryTimer);
    secretStatsExpiryTimer = undefined;
    if (preserveHiddenIds) {
        lockedSecretDefinitionIds = new Set((definitionsCache.getStale(definitionsCacheKey()) ?? [])
            .filter(definition => definition.secret)
            .map(definition => definition.id));
    }
    secretStatsAccessToken = null;
    secretStatsAccessExpiresAt = null;
    clearSecretStatsCaches();
    if (notify) invalidateResource('stats', 'secret-access');
}

function refreshSecretStatsAccess(): void {
    if (secretStatsAccessToken && secretStatsAccessExpiresAt !== null
        && secretStatsAccessExpiresAt <= Date.now()) {
        clearSecretStatsAccess(true);
    }
}

subscribeToResourceInvalidation('stats', origin => {
    // Linked task mutations update stat entries on the server without calling recordEntry.
    if (origin === 'task') clearDataCaches();
});

export const statService = {
    hasSecretStatsAccess(): boolean {
        refreshSecretStatsAccess();
        return Boolean(secretStatsAccessToken && secretStatsAccessExpiresAt
            && secretStatsAccessExpiresAt > Date.now());
    },

    getSecretStatsAccessExpiresAt(): number | null {
        return this.hasSecretStatsAccess() ? secretStatsAccessExpiresAt : null;
    },

    async unlockSecretStats(password: string): Promise<number> {
        const response = await apiFetch(`${STATS_URL}/secret-access`, {
            method: 'POST',
            body: JSON.stringify({ password }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getAuthHeaders() },
        });
        if (!response.ok) throw new Error('Could not unlock secret statistics');
        const grant = await response.json() as { accessToken: string; expiresAt: string };
        const expiresAt = Date.parse(grant.expiresAt);
        if (!grant.accessToken || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            throw new Error('Could not unlock secret statistics');
        }
        secretStatsAccessToken = grant.accessToken;
        secretStatsAccessExpiresAt = expiresAt;
        lockedSecretDefinitionIds.clear();
        if (secretStatsExpiryTimer !== undefined) clearTimeout(secretStatsExpiryTimer);
        secretStatsExpiryTimer = setTimeout(() => {
            if (secretStatsAccessExpiresAt && secretStatsAccessExpiresAt <= Date.now()) {
                this.lockSecretStats();
            }
        }, Math.max(0, expiresAt - Date.now()));
        clearSecretStatsCaches();
        invalidateResource('stats', 'secret-access');
        return expiresAt;
    },

    async updateSecret(id: string, secret: boolean): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${id}/secret`, {
            method: 'PUT',
            body: JSON.stringify({ secret }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to update statistic privacy');
        const definition = await response.json() as StatDefinition;
        if (secret && !this.hasSecretStatsAccess()) {
            lockedSecretDefinitionIds.add(id);
            clearSecretStatsCaches();
        } else {
            lockedSecretDefinitionIds.delete(id);
            invalidateDefinitionsCache();
        }
        invalidateResource('stats', 'stat-definition');
        return definition;
    },

    lockSecretStats(notify = true): void {
        clearSecretStatsAccess(true, notify);
    },

    getCachedDefinitions(): StatDefinition[] | undefined {
        refreshSecretStatsAccess();
        const definitions = definitionsCache.getStale(definitionsCacheKey());
        return definitions && !this.hasSecretStatsAccess()
            ? definitions.filter(definition => !definition.secret)
            : definitions;
    },

    async getDefinitions(forceRefresh = false): Promise<StatDefinition[]> {
        refreshSecretStatsAccess();
        const key = definitionsCacheKey();
        const cachedDefinitions = definitionsCache.get(key);
        if (cachedDefinitions && !forceRefresh) {
            return this.hasSecretStatsAccess()
                ? cachedDefinitions
                : cachedDefinitions.filter(definition => !definition.secret);
        }

        const pendingRequest = definitionsRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = secretAccessGeneration;
        const request = apiFetch(`${STATS_URL}/definitions`, { headers: getStatAuthHeaders() })
            .then(response => {
                if (!response.ok) throw new Error('Failed to fetch stat definitions');
                return response.json() as Promise<StatDefinition[]>;
            })
            .then(definitions => {
                if (requestGeneration !== secretAccessGeneration) {
                    return definitions.filter(definition => !lockedSecretDefinitionIds.has(definition.id));
                }
                definitionsCache.set(key, definitions);
                return definitions;
            });

        definitionsRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (definitionsRequests.get(key) === request) definitionsRequests.delete(key);
        }
    },

    async prefetchLastMonth(): Promise<void> {
        refreshSecretStatsAccess();
        const range = getLastMonthWindow();
        const key = `${getAuthCacheScope()}:${range.from}:${range.to}`;
        const pendingRequest = lastMonthPrefetchRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = statCacheGeneration;
        const request = (async () => {
            const params = new URLSearchParams({ from: range.from, to: range.to });
            const response = await apiFetch(`${STAT_BOOTSTRAP_URL}?${params}`, {
                headers: getStatAuthHeaders(),
            });
            if (!response.ok) throw new Error('Failed to warm statistics');

            const bootstrap = await response.json() as StatBootstrapResponse;
            if (requestGeneration !== statCacheGeneration) return;

            definitionsCache.set(definitionsCacheKey(), bootstrap.definitions);
            bootstrap.definitions.forEach(definition => {
                const entries = bootstrap.entries[definition.id] ?? [];
                rememberEntries(entries);
                entryCache.set(
                    entryCacheKey(definition.id, range.from, range.to),
                    entries,
                    CURRENT_STAT_DATA_TTL_MS,
                );
                const summary = bootstrap.summaries[definition.id];
                if (summary) {
                    summaryCache.set(
                        summaryCacheKey(definition.id, range.from, range.to),
                        summary,
                        CURRENT_STAT_DATA_TTL_MS,
                    );
                }
            });
        })();

        lastMonthPrefetchRequests.set(key, request);
        try {
            await request;
        } finally {
            if (lastMonthPrefetchRequests.get(key) === request) {
                lastMonthPrefetchRequests.delete(key);
            }
        }
    },

    async createDefinition(req: CreateDefinitionRequest): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions`, {
            method: 'POST',
            body: JSON.stringify(req),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to create stat definition');
        const definition = await response.json() as StatDefinition;
        invalidateDefinitionsCache();
        invalidateResource('stats', 'stat-definition');
        return definition;
    },

    async deleteDefinition(id: string): Promise<void> {
        const response = await apiFetch(`${STATS_URL}/definitions/${id}`, {
            method: 'DELETE',
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to delete stat definition');
        invalidateDefinitionsCache();
        invalidateEntryCache(id);
        invalidateSummaryCache(id);
        invalidateInsightsCache();
        invalidateResource('stats', 'stat-definition');
    },

    async updateDefinition(id: string, req: UpdateDefinitionRequest): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${id}`, {
            method: 'PUT',
            body: JSON.stringify(req),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to update stat definition');
        invalidateDefinitionsCache();
        invalidateEntryCache(id);
        invalidateSummaryCache(id);
        invalidateInsightsCache();
        invalidateRecurringTaskResources();
        return response.json();
    },

    async updateArchived(id: string, archived: boolean): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${id}/archived`, {
            method: 'PUT',
            body: JSON.stringify({ archived }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to archive stat');
        invalidateDefinitionsCache();
        invalidateInsightsCache();
        invalidateResource('stats', 'stat-definition');
        return response.json();
    },

    async updateStatsPageVisibility(id: string, showOnStatsPage: boolean): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${id}/stats-page-visibility`, {
            method: 'PUT',
            body: JSON.stringify({ showOnStatsPage }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to update Stats page visibility');
        invalidateDefinitionsCache();
        invalidateResource('stats', 'stat-definition');
        return response.json();
    },

    async createRecurringTask(definitionId: string, recurrence: StatRecurringTaskDraft): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task`, {
            method: 'POST',
            body: JSON.stringify({
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                recurrenceFrequency: recurrence.recurrenceFrequency,
                recurrenceDaysOfWeek: recurrence.recurrenceDaysOfWeek,
                timeOfDay: recurrence.timeOfDay,
                importance: recurrence.importance,
                taskName: recurrence.taskName,
            }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to create recurring task');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        invalidateResource('tasks');
        invalidateResource('stats', 'task');
        return response.json();
    },

    async getRecurringTask(definitionId: string): Promise<TaskSeries> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task`, {
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to fetch recurring task');
        return response.json();
    },

    async getLinkedTasks(definitionId: string): Promise<StatLinkedTasks> {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const response = await apiFetch(
            `${STATS_URL}/definitions/${definitionId}/linked-tasks?${new URLSearchParams({ timeZone })}`,
            { headers: getStatAuthHeaders() },
        );
        if (!response.ok) throw new Error('Failed to fetch the connected tasks');
        return response.json();
    },

    async getWeeklyTaskSchedule(definitionId: string, weekStartDate?: string): Promise<StatWeeklyTaskSchedule> {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const params = new URLSearchParams({ timeZone });
        if (weekStartDate) params.set('weekStartDate', weekStartDate);
        const response = await apiFetch(
            `${STATS_URL}/definitions/${definitionId}/weekly-task-schedule?${params}`,
            { headers: getStatAuthHeaders() },
        );
        if (!response.ok) throw new Error('Failed to fetch the task schedule');
        return response.json();
    },

    async replaceWeeklyTaskSchedule(
        definitionId: string,
        schedule: StatWeeklyTaskScheduleDraft,
    ): Promise<StatWeeklyTaskSchedule> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/weekly-task-schedule`, {
            method: 'PUT',
            body: JSON.stringify({
                taskName: schedule.taskName,
                daysOfWeek: schedule.daysOfWeek,
                timeOfDay: schedule.timeOfDay,
                importance: schedule.importance,
                weekStartDate: schedule.weekStartDate,
                weekCount: schedule.weekCount,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to update the task schedule');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        invalidateResource('stats', 'task');
        return response.json();
    },

    /** Saves a week planned in the calendar: each listed stat's tasks that week move to exactly these local times and durations. */
    async replaceWeekPlan(weekStartDate: string, itemsByStat: Record<string, { at: string; durationMinutes: number }[]>): Promise<void> {
        const response = await apiFetch(`${STATS_URL}/week-plan`, {
            method: 'PUT',
            body: JSON.stringify({
                weekStartDate,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                itemsByStat,
            }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? 'Failed to save the week plan');
        invalidateRecurringTaskResources();
        invalidateResource('tasks');
        invalidateResource('stats', 'task');
    },

    async updateRecurringTask(definitionId: string, recurrence: StatRecurringTaskDraft): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task`, {
            method: 'PUT',
            body: JSON.stringify({
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                recurrenceFrequency: recurrence.recurrenceFrequency,
                recurrenceDaysOfWeek: recurrence.recurrenceDaysOfWeek,
                timeOfDay: recurrence.timeOfDay,
                importance: recurrence.importance,
                taskName: recurrence.taskName,
            }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to update recurring task');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        invalidateResource('tasks');
        invalidateResource('stats', 'task');
        return response.json();
    },

    async deleteRecurringTaskSeries(definitionId: string): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task/series`, {
            method: 'DELETE',
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to delete recurring task series');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        return response.json();
    },

    async deleteRecurringTaskFutureOccurrences(definitionId: string): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task/future`, {
            method: 'DELETE',
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to delete future recurring tasks');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        invalidateResource('tasks');
        return response.json();
    },

    async disconnectRecurringTask(definitionId: string): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/recurring-task`, {
            method: 'DELETE',
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to disconnect recurring task');
        invalidateDefinitionsCache();
        invalidateResource('stats', 'stat-definition');
        return response.json();
    },

    async linkFocusTask(definitionId: string, taskName: string): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/focus-task`, {
            method: 'PUT',
            body: JSON.stringify({ taskName }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to link task focus time');
        invalidateDefinitionsCache();
        invalidateResource('stats', 'stat-definition');
        return response.json();
    },

    async startFocusTask(
        definitionId: string,
        taskName: string,
        importance: number,
        scheduledPerformDateTime?: string,
        reminderMinutesBefore: number | null = null,
    ): Promise<import('../../types/Task').Task> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/focus-task/start`, {
            method: 'POST',
            body: JSON.stringify({
                taskName,
                importance,
                scheduledPerformDateTime,
                reminderMinutesBefore,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to start focus task');
        invalidateDefinitionsCache();
        invalidateRecurringTaskResources();
        return response.json();
    },

    async unlinkFocusTask(definitionId: string, taskName?: string): Promise<StatDefinition> {
        const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/focus-task`, {
            method: 'DELETE',
            body: taskName ? JSON.stringify({ taskName }) : undefined,
            headers: getStatAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to unlink task focus time');
        invalidateDefinitionsCache();
        invalidateResource('stats', 'stat-definition');
        return response.json();
    },

    async reorderDefinitions(definitionIds: string[]): Promise<StatDefinition[]> {
        const response = await apiFetch(`${STATS_URL}/definitions/order`, {
            method: 'PUT',
            body: JSON.stringify({ definitionIds }),
            headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
        });
        if (!response.ok) throw new Error('Failed to reorder stat definitions');
        invalidateDefinitionsCache();
        return response.json();
    },

    async getEntries(
        definitionId: string,
        from: string,
        to: string,
        forceRefresh = false,
    ): Promise<StatEntry[]> {
        refreshSecretStatsAccess();
        const key = entryCacheKey(definitionId, from, to);
        const cachedEntries = entryCache.get(key);
        if (cachedEntries && !forceRefresh) {
            return applyOptimisticOverrides(cachedEntries, from, to, definitionId);
        }

        const pendingRequest = entryRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = statCacheGeneration;
        const accessGeneration = secretAccessGeneration;
        const params = new URLSearchParams({ statDefinitionId: definitionId, from, to });
        const request = apiFetch(`${STATS_URL}/entries?${params}`, { headers: getStatAuthHeaders() })
            .then(response => {
                if (!response.ok) throw new Error('Failed to fetch stat entries');
                return response.json() as Promise<StatEntry[]>;
            })
            .then(entries => {
                if (accessGeneration !== secretAccessGeneration) {
                    return entries.filter(entry => !lockedSecretDefinitionIds.has(entry.statDefinitionId));
                }
                rememberEntries(entries);
                if (requestGeneration === statCacheGeneration) {
                    entryCache.set(
                        key,
                        entries,
                        isCurrentOrFutureRange(to) ? CURRENT_STAT_DATA_TTL_MS : HISTORICAL_STAT_ENTRIES_TTL_MS,
                    );
                }
                return applyOptimisticOverrides(entries, from, to, definitionId);
            });

        entryRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (entryRequests.get(key) === request) entryRequests.delete(key);
        }
    },

    getCachedEntries(definitionId: string, from: string, to: string): StatEntry[] | undefined {
        refreshSecretStatsAccess();
        const entries = entryCache.getStale(entryCacheKey(definitionId, from, to));
        return entries ? applyOptimisticOverrides(entries, from, to, definitionId) : undefined;
    },

    async getFocusTime(
        definitionId: string,
        from: string,
        to: string,
        forceRefresh = false,
    ): Promise<StatFocusTimeEntry[]> {
        refreshSecretStatsAccess();
        const key = focusTimeCacheKey(definitionId, from, to);
        const cachedFocusTime = focusTimeCache.get(key);
        if (cachedFocusTime && !forceRefresh) return cachedFocusTime;

        const pendingRequest = focusTimeRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = statCacheGeneration;
        const params = new URLSearchParams({ from, to });
        const request = apiFetch(`${STATS_URL}/definitions/${definitionId}/focus-time?${params}`, {
            headers: getStatAuthHeaders(),
        })
            .then(response => {
                if (!response.ok) throw new Error('Failed to fetch task focus time');
                return response.json() as Promise<StatFocusTimeEntry[]>;
            })
            .then(entries => {
                if (requestGeneration === statCacheGeneration) {
                    focusTimeCache.set(
                        key,
                        entries,
                        isCurrentOrFutureRange(to) ? CURRENT_STAT_DATA_TTL_MS : DERIVED_STAT_DATA_TTL_MS,
                    );
                }
                return entries;
            });

        focusTimeRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (focusTimeRequests.get(key) === request) focusTimeRequests.delete(key);
        }
    },

    /** Days (YYYY-MM-DD) in [from, to] on which a task linked to the stat was scheduled. */
    async getScheduledDates(definitionId: string, from: string, to: string): Promise<string[]> {
        refreshSecretStatsAccess();
        return scheduledDatesCache.get(scheduledDatesCacheKey(definitionId, from, to), async () => {
            const params = new URLSearchParams({ from, to });
            const response = await apiFetch(`${STATS_URL}/definitions/${definitionId}/scheduled-dates?${params}`, {
                headers: getStatAuthHeaders(),
            });
            if (!response.ok) throw new Error('Failed to fetch scheduled stat days');
            return response.json() as Promise<string[]>;
        });
    },

    getCachedScheduledDates(definitionId: string, from: string, to: string): string[] | undefined {
        return scheduledDatesCache.getStale(scheduledDatesCacheKey(definitionId, from, to));
    },

    getCachedFocusTime(definitionId: string, from: string, to: string): StatFocusTimeEntry[] | undefined {
        refreshSecretStatsAccess();
        return focusTimeCache.getStale(focusTimeCacheKey(definitionId, from, to));
    },

    async getTodayEntries(): Promise<StatEntry[]> {
        refreshSecretStatsAccess();
        const date = localDateString();
        const accessGeneration = secretAccessGeneration;
        const entries = await dailyEntriesCache.get(dailyEntriesCacheKey(date), async () => {
            const response = await apiFetch(`${STATS_URL}/entries/today`, { headers: getStatAuthHeaders() });
            if (!response.ok) throw new Error("Failed to fetch today's entries");
            return response.json();
        }, CURRENT_STAT_DATA_TTL_MS);
        if (accessGeneration !== secretAccessGeneration) {
            return entries.filter(entry => !lockedSecretDefinitionIds.has(entry.statDefinitionId));
        }
        return applyOptimisticOverrides(entries, date, date);
    },

    async getSummary(
        definitionId: string,
        from: string,
        to: string,
        forceRefresh = false,
    ): Promise<StatSummary> {
        refreshSecretStatsAccess();
        const key = summaryCacheKey(definitionId, from, to);
        const cachedSummary = summaryCache.get(key);
        if (cachedSummary && !forceRefresh) return cachedSummary;

        const pendingRequest = summaryRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = statCacheGeneration;
        const params = new URLSearchParams({ from, to });
        const request = apiFetch(`${STATS_URL}/definitions/${definitionId}/summary?${params}`, {
            headers: getStatAuthHeaders(),
        })
            .then(response => {
                if (!response.ok) throw new Error('Failed to fetch stat summary');
                return response.json() as Promise<StatSummary>;
            })
            .then(summary => {
                if (requestGeneration === statCacheGeneration) {
                    summaryCache.set(
                        key,
                        summary,
                        isCurrentOrFutureRange(to) ? CURRENT_STAT_DATA_TTL_MS : DERIVED_STAT_DATA_TTL_MS,
                    );
                }
                return summary;
            });

        summaryRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (summaryRequests.get(key) === request) summaryRequests.delete(key);
        }
    },

    getCachedSummary(definitionId: string, from: string, to: string): StatSummary | undefined {
        refreshSecretStatsAccess();
        return summaryCache.getStale(summaryCacheKey(definitionId, from, to));
    },

    clearSummaryCache(): void {
        summaryCache.clear();
    },

    clearDataCache(): void {
        clearDataCaches();
    },

    clearCache(): void {
        definitionsCache.clear();
        definitionsRequests.clear();
        lastMonthPrefetchRequests.clear();
        knownEntries.clear();
        optimisticEntryOverrides.clear();
        clearDataCaches();
    },

    async getInsights(
        definitionId: string,
        from: string,
        to: string,
        forceRefresh = false,
    ): Promise<StatInsights> {
        refreshSecretStatsAccess();
        const key = insightsCacheKey(definitionId, from, to);
        const cachedInsights = insightsCache.get(key);
        if (cachedInsights && !forceRefresh) return cachedInsights;

        const pendingRequest = insightsRequests.get(key);
        if (pendingRequest) return pendingRequest;

        const requestGeneration = statCacheGeneration;
        const params = new URLSearchParams({ from, to });
        const request = apiFetch(`${STATS_URL}/definitions/${definitionId}/insights?${params}`, {
            headers: getStatAuthHeaders(),
        })
            .then(response => {
                if (!response.ok) throw new Error('Failed to fetch stat insights');
                return response.json() as Promise<StatInsights>;
            })
            .then(insights => {
                if (requestGeneration === statCacheGeneration) {
                    insightsCache.set(
                        key,
                        insights,
                        isCurrentOrFutureRange(to) ? CURRENT_STAT_DATA_TTL_MS : DERIVED_STAT_DATA_TTL_MS,
                    );
                }
                return insights;
            });

        insightsRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (insightsRequests.get(key) === request) insightsRequests.delete(key);
        }
    },

    async getEntriesByDate(date: string): Promise<StatEntry[]> {
        refreshSecretStatsAccess();
        const accessGeneration = secretAccessGeneration;
        const entries = await dailyEntriesCache.get(dailyEntriesCacheKey(date), async () => {
            const response = await apiFetch(`${STATS_URL}/entries/by-date?date=${date}`, { headers: getStatAuthHeaders() });
            if (!response.ok) throw new Error(`Failed to fetch entries for ${date}`);
            return response.json();
        }, isCurrentOrFutureRange(date) ? CURRENT_STAT_DATA_TTL_MS : DERIVED_STAT_DATA_TTL_MS);
        if (accessGeneration !== secretAccessGeneration) {
            return entries.filter(entry => !lockedSecretDefinitionIds.has(entry.statDefinitionId));
        }
        return applyOptimisticOverrides(entries, date, date);
    },

    async recordEntry(req: RecordEntryRequest): Promise<StatEntry | null> {
        const optimisticWrite = applyOptimisticRecord(req);
        let response: Response | undefined;
        try {
            response = await apiFetch(`${STATS_URL}/entries`, {
                method: 'POST',
                body: JSON.stringify(req),
                headers: { 'Content-Type': 'application/json; charset=UTF-8', ...getStatAuthHeaders() },
            });
            if (!response.ok) throw new Error('Failed to record stat entry');
            const responseEntry = response.status === 204
                ? null
                : await response.json() as StatEntry | null;
            const entry = responseEntry
                ? { ...responseEntry, statDefinitionId: req.statDefinitionId }
                : null;
            clearOptimisticWrite(optimisticWrite, false);
            if (entry) knownEntries.set(entryIdentity(entry.statDefinitionId, entry.date), entry);
            else knownEntries.delete(entryIdentity(req.statDefinitionId, req.date ?? localDateString()));
            // A write can create a derived sleep-duration entry for a different definition and date.
            clearDataCaches();
            invalidateResource('stats', 'stat');
            return entry;
        } catch (error) {
            clearOptimisticWrite(optimisticWrite, true);
            if (!response || response.ok || response.status >= 500) {
                clearDataCaches();
                // A lost response may follow a server commit, so refresh both linked sides.
                invalidateResource('stats', 'stat');
            }
            throw error;
        }
    },
};
