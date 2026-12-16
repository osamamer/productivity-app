import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, PermissionsAndroid, Platform, StyleSheet, View } from 'react-native';

import { boundariesUnlockRemaining, clearBoundariesSession, unlockBoundaries } from '@/lib/boundariesSession';
import { readPage, writePage } from '@/lib/pageCache';
import { SkeletonBar, SkeletonBlock, SkeletonCards, SkeletonPulse } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/providers/ThemeProvider';
import { BOUNDARIES_PASSWORDS_KEY, loadBoundariesPasswordsSet } from '@/services/pageResources';
import { BoundariesSetup } from './BoundariesSetup';

interface BoundariesAccess {
  /** Whether changes are allowed: the unlock password was entered less than ten minutes ago. */
  editable: boolean;
  unlock: () => void;
  lock: () => void;
}

const BoundariesAccessContext = createContext<BoundariesAccess>({ editable: false, unlock: () => {}, lock: () => {} });

export function useBoundariesAccess(): BoundariesAccess {
  return useContext(BoundariesAccessContext);
}

/**
 * Boundaries can always be looked at; changing them needs the unlock password, which lasts ten
 * minutes including navigation and time in the background. Without passwords yet, sets them up first.
 */
export function BoundariesGate({ children }: PropsWithChildren) {
  const { colors } = useAppTheme();
  const [state, setState] = useState<'loading' | 'setup' | 'ready'>(() => {
    const cached = readPage<boolean>(BOUNDARIES_PASSWORDS_KEY);
    if (!cached) return 'loading';
    return cached.value ? 'ready' : 'setup';
  });
  const [editable, setEditable] = useState(() => boundariesUnlockRemaining() > 0);

  const unlock = useCallback(() => {
    unlockBoundaries();
    setEditable(true);
  }, []);
  const lock = useCallback(() => {
    clearBoundariesSession();
    setEditable(false);
  }, []);

  useEffect(() => {
    let active = true;
    void loadBoundariesPasswordsSet()
      .then(hasPasswords => {
        if (active) setState(hasPasswords ? 'ready' : 'setup');
      })
      .catch(cause => {
        console.error('Could not check Boundaries password status:', cause);
        if (active) setState('setup');
      });
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      void PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
        .then(granted => (granted ? undefined : PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)))
        .catch(cause => {
          // Non-fatal: the status notification just won't be visible.
          console.warn('Notification permission request failed:', cause);
        });
    }
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!editable) return;
    const lockIfExpired = () => {
      if (boundariesUnlockRemaining() === 0) setEditable(false);
    };
    const timer = setTimeout(lockIfExpired, boundariesUnlockRemaining());
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') lockIfExpired();
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [editable]);

  const access = useMemo(() => ({ editable, unlock, lock }), [editable, unlock, lock]);

  if (state === 'loading') {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <SkeletonPulse label="Loading Boundaries">
          <SkeletonBar width="52%" height={28} />
          <SkeletonBlock width="100%" height={112} radius={20} />
          <SkeletonCards count={3} />
        </SkeletonPulse>
      </View>
    );
  }
  if (state === 'setup') {
    return (
      <BoundariesSetup
        onDone={() => {
          writePage(BOUNDARIES_PASSWORDS_KEY, true);
          unlock();
          setState('ready');
        }}
      />
    );
  }
  return <BoundariesAccessContext.Provider value={access}>{children}</BoundariesAccessContext.Provider>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, paddingHorizontal: 18, paddingTop: 72 },
});
