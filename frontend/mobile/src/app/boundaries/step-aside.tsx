import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Switch, View } from 'react-native';

import { useBoundariesAccess } from '@/components/boundaries/BoundariesGate';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { rememberInstalledApps } from '@/lib/boundaryAppsCache';
import { useAppTheme } from '@/providers/ThemeProvider';
import { Boundaries, type InstalledApp } from '@/services/boundaries';

interface Loaded {
  apps: InstalledApp[];
  stepAside: Set<string>;
  shizukuGranted: boolean;
}

async function load(): Promise<Loaded | null> {
  if (!Boundaries) return null;
  const [apps, stepAsideJson, shizukuGranted] = await Promise.all([
    Boundaries.getInstalledApps(),
    Boundaries.getStepAsidePackages(),
    Boundaries.isShizukuPermissionGranted(),
  ]);
  const stepAside = new Set<string>(JSON.parse(stepAsideJson) as string[]);
  // Chosen apps first, then alphabetical.
  apps.sort((a, b) => Number(!stepAside.has(a.packageName)) - Number(!stepAside.has(b.packageName)) || a.appName.localeCompare(b.appName));
  rememberInstalledApps(apps);
  return { apps, stepAside, shizukuGranted };
}

export default function StepAside() {
  const { colors } = useAppTheme();
  const { editable } = useBoundariesAccess();
  const [data, setData] = useState<Loaded | null>(null);

  useFocusEffect(useCallback(() => {
    load().then(setData).catch(cause => console.error('Could not load the step-aside list:', cause));
  }, []));

  const toggle = useCallback((packageName: string) => {
    if (!Boundaries) return;
    const module = Boundaries;
    setData(current => {
      if (!current) return current;
      const next = new Set(current.stepAside);
      if (next.has(packageName)) next.delete(packageName); else next.add(packageName);
      module.setStepAsidePackages(JSON.stringify([...next]))
        .catch(cause => console.error('Could not save the step-aside list:', cause));
      return { ...current, stepAside: next };
    });
  }, []);

  return (
    <Screen back>
      <AppText variant="display">Step aside</AppText>
      <AppText variant="caption" color="muted">
        {'Some apps refuse to run while an accessibility service is on - banking apps especially. ' +
          'While one of these apps is open, Claritard turns its own accessibility service off automatically, ' +
          'pauses every boundary, and turns everything back on when you leave the app.'}
      </AppText>
      {!data ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <>
          {data.stepAside.size === 0 && (
            <AppText variant="caption" color="muted" style={styles.note}>
              Nothing is on the list yet. Add your banking apps: boundaries step aside only while one of them is open.
            </AppText>
          )}
          {!editable && (
            <AppText variant="caption" color="muted" style={styles.note}>
              Changing the list needs the unlock password first.
            </AppText>
          )}
          {!data.shizukuGranted && (
            <AppText variant="caption" color="muted" style={styles.note}>
              {"Shizuku isn't allowed yet, so the automatic part can't work: the apps above are never blocked, but their warning may still appear."}
            </AppText>
          )}
          <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {data.apps.map((app, index) => {
              const on = data.stepAside.has(app.packageName);
              return (
                <View
                  key={app.packageName}
                  style={[
                    styles.row,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  ]}>
                  {app.icon
                    ? <Image source={{ uri: `data:image/png;base64,${app.icon}` }} style={styles.icon} />
                    : <View style={[styles.icon, { backgroundColor: colors.surfaceRaised }]} />}
                  <View style={styles.copy}>
                    <AppText variant="label" numberOfLines={1}>{app.appName}</AppText>
                    <AppText variant="caption" color="muted" numberOfLines={1}>{app.packageName}</AppText>
                  </View>
                  <Switch
                    value={on}
                    disabled={!editable}
                    onValueChange={() => toggle(app.packageName)}
                    trackColor={{ true: colors.accent, false: colors.border }}
                    thumbColor={colors.surface}
                  />
                </View>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: 40 },
  note: { marginTop: 8 },
  list: { marginTop: 12, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  icon: { width: 40, height: 40, borderRadius: 11 },
  copy: { flex: 1, gap: 2 },
});
