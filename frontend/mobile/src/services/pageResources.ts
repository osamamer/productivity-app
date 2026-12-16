import { loadInstalledApps } from '@/lib/boundaryAppsCache';
import type { AppRule, AppUsage } from '@/lib/boundaryRules';
import { localDate } from '@/lib/date';
import { invalidatePages, loadPage, readPage } from '@/lib/pageCache';
import { Boundaries, type EnforcementState } from '@/services/boundaries';
import type { MeditationSession, Note, NoteCategory, StatDefinition, StatEntry, StatGroup } from '@/types/models';
import { api } from './api';
import { loadMeditationStats, meditationStatsRange } from './meditationResources';
import { loadMeditationSettings, meditationSettingsStorageKey } from './meditationSettings';

export const BOUNDARIES_PASSWORDS_KEY = 'boundaries-passwords-set';
export const BOUNDARIES_STATUS_KEY = 'boundaries-status';

export interface BoundariesStatus {
  enforcement: EnforcementState;
  rules: AppRule[];
  usage: Record<string, AppUsage>;
  accessibility: boolean;
  deviceAdmin: boolean;
  shizukuRunning: boolean;
  shizukuGranted: boolean;
  mediaControl: boolean;
}

export interface NotesPageData {
  notes: Note[];
  categories: NoteCategory[];
}

export interface StatsPageData {
  definitions: StatDefinition[];
  entries: StatEntry[];
  groups: StatGroup[];
}

const AUTOMATIC_SYSTEM_KEYS = new Set(['meditated', 'meditation_minutes']);

export function isManualStatDefinition(definition: StatDefinition): boolean {
  if (definition.archived) return false;
  return !definition.systemKey || !AUTOMATIC_SYSTEM_KEYS.has(definition.systemKey);
}

export async function loadMentalThreads() {
  const [threads, summary] = await Promise.all([api.mentalThreads.all(true), api.mentalThreads.summary()]);
  return { threads, summary };
}

export async function loadActiveMeditationSession() {
  const previous = readPage<MeditationSession | undefined>('meditation-active');
  const session = await api.meditation.active();
  if (previous?.value && previous.value.id !== session?.id) {
    invalidatePages(['stats:meditation:']);
  }
  return session;
}

export async function loadNotesPage(): Promise<NotesPageData> {
  const [notes, categories] = await Promise.all([api.notes.all(), api.notes.categories()]);
  return { notes, categories };
}

export async function loadStatsPage(): Promise<StatsPageData> {
  const [definitions, entries, groups] = await Promise.all([
    api.stats.definitions(),
    api.stats.today(),
    api.stats.groups(),
  ]);
  return { definitions: definitions.filter(isManualStatDefinition), entries, groups };
}

export async function loadBoundariesPasswordsSet(force = false): Promise<boolean> {
  if (!Boundaries) return false;
  return loadPage(BOUNDARIES_PASSWORDS_KEY, () => Boundaries!.hasPasswordsSet(), force);
}

export async function loadBoundariesStatus(force = false): Promise<BoundariesStatus | null> {
  if (!Boundaries) return null;
  return loadPage(BOUNDARIES_STATUS_KEY, async () => {
    const [enforcement, rules, usage, accessibility, deviceAdmin, shizukuRunning, shizukuGranted, mediaControl] = await Promise.all([
      Boundaries!.getEnforcementState(),
      Boundaries!.getRules(),
      Boundaries!.getUsageToday(),
      Boundaries!.isAccessibilityServiceEnabled(),
      Boundaries!.isDeviceAdminActive(),
      Boundaries!.isShizukuRunning(),
      Boundaries!.isShizukuPermissionGranted(),
      Boundaries!.isMediaControlAllowed(),
    ]);
    return {
      enforcement,
      rules: JSON.parse(rules) as AppRule[],
      usage: JSON.parse(usage) as Record<string, AppUsage>,
      accessibility,
      deviceAdmin,
      shizukuRunning,
      shizukuGranted,
      mediaControl,
    };
  }, force);
}

export function warmMentalPages(userId?: string): void {
  const range = meditationStatsRange();
  const reads = [
    loadPage('mental-threads', loadMentalThreads),
    loadPage('mental-state', () => api.mentalState.history()),
    loadPage('meditation-active', loadActiveMeditationSession, true),
    loadPage(range.key, () => loadMeditationStats(range.from, range.to, api.stats)),
    loadMeditationSettings(meditationSettingsStorageKey(userId)),
  ];
  void Promise.allSettled(reads).then(results => {
    results.forEach(result => {
      if (result.status === 'rejected') console.error('Could not warm mental page:', result.reason);
    });
  });
}

export function warmMorePages(): void {
  const reads: Promise<unknown>[] = [
    loadPage('notes', loadNotesPage),
    loadPage(`stats:${localDate()}`, loadStatsPage),
    loadPage('preferences', () => api.preferences.get()),
  ];
  if (Boundaries) {
    reads.push(
      loadBoundariesPasswordsSet(),
      loadBoundariesStatus(),
      loadInstalledApps(),
    );
  }
  void Promise.allSettled(reads).then(results => {
    results.forEach(result => {
      if (result.status === 'rejected') console.error('Could not warm more page:', result.reason);
    });
  });
}
