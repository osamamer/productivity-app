import { Boundaries, type InstalledApp } from '@/services/boundaries';

// Installed apps (with icons) from the last list load, so Boundaries screens open without reloading them all.
const apps = new Map<string, InstalledApp>();
let listCache: InstalledApp[] | null = null;
let inFlight: Promise<InstalledApp[]> | null = null;

export function rememberInstalledApps(list: InstalledApp[]) {
  listCache = list;
  apps.clear();
  for (const app of list) apps.set(app.packageName, app);
}

export function installedApp(packageName: string): InstalledApp | undefined {
  return apps.get(packageName);
}

export function cachedInstalledApps(): InstalledApp[] | null {
  return listCache;
}

export function cachedInstalledAppsMap(): Map<string, InstalledApp> {
  return new Map(apps);
}

export async function loadInstalledApps(force = false): Promise<InstalledApp[]> {
  if (!Boundaries) return [];
  if (!force && listCache) return listCache;
  if (inFlight && !force) return inFlight;
  const request = Boundaries.getInstalledApps().then(list => {
    rememberInstalledApps(list);
    return list;
  });
  inFlight = request;
  try {
    return await request;
  } finally {
    if (inFlight === request) inFlight = null;
  }
}
