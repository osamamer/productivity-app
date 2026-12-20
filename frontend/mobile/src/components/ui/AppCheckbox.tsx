import { StyleSheet } from 'react-native';

import { TaskCheckbox } from '@/components/tasks/TaskCheckbox';
import { SilentPressable } from '@/components/ui/SilentPressable';
import { useAppTheme } from '@/providers/ThemeProvider';

/** The app's on/off control: a checkbox in the accent colour, taking the same props as React Native's Switch. */
export function AppCheckbox({ value, onValueChange, disabled, accessibilityLabel }: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <SilentPressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={() => onValueChange(!value)}
      style={[styles.target, disabled && styles.disabled]}
    >
      <TaskCheckbox checked={value} color={colors.accent} uncheckedColor={colors.textMuted} size={22} />
    </SilentPressable>
  );
}

const styles = StyleSheet.create({
  target: { minWidth: 30, minHeight: 30, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
});
