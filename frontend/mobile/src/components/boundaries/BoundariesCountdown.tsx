import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';

export function BoundariesCountdown({ label, seconds }: { label: string; seconds: number }) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');

  return (
    <AppText variant="caption" color="muted">
      {label}{' '}
      <AppText variant="caption" color="muted" style={styles.digits}>{minutes}:{remainder}</AppText>
    </AppText>
  );
}

const styles = StyleSheet.create({
  digits: { fontVariant: ['tabular-nums'] },
});
