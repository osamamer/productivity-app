import { Stack } from 'expo-router';

import { BoundariesGate } from '@/components/boundaries/BoundariesGate';
import { useAppTheme } from '@/providers/ThemeProvider';

export default function BoundariesLayout() {
  const { colors } = useAppTheme();

  return (
    <BoundariesGate>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </BoundariesGate>
  );
}
