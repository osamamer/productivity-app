import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/providers/ThemeProvider';
import { AppInput } from './AppInput';
import { AppText } from './AppText';
import { SilentPressable } from './SilentPressable';

interface Option {
  value: string;
  label: string;
}

export function matchingOptions<T extends Option>(options: T[], query: string): T[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return options;
  return options.filter(option => option.label.toLocaleLowerCase().includes(needle));
}

/**
 * A closed field that opens in place into a search box and a short scrolling list.
 * It expands inline rather than in a nested modal so it works inside sheets.
 */
export function SearchableSelect({ value, options, onChange, placeholder = 'Choose…', searchPlaceholder = 'Search' }: {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find(option => option.value === value);
  const visible = matchingOptions(options, query);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
  }

  return (
    <View style={[styles.box, { borderColor: open ? colors.accent : colors.border, backgroundColor: colors.background }]}>
      <SilentPressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(current => !current);
          setQuery('');
        }}
        style={({ pressed }) => [styles.field, pressed && { opacity: 0.72 }]}>
        <AppText numberOfLines={1} style={[styles.fieldText, !selected && { color: colors.textMuted }]}>
          {selected?.label ?? placeholder}
        </AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </SilentPressable>
      {open && (
        <View style={[styles.panel, { borderTopColor: colors.border }]}>
          <AppInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (visible.length === 1) choose(visible[0].value);
            }}
          />
          <ScrollView style={styles.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {visible.length === 0 ? (
              <AppText variant="caption" color="muted" style={styles.empty}>No matches</AppText>
            ) : visible.map(option => {
              const isSelected = option.value === value;
              return (
                <SilentPressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => choose(option.value)}
                  style={({ pressed }) => [
                    styles.option,
                    isSelected && { backgroundColor: colors.surfaceRaised },
                    pressed && { opacity: 0.72 },
                  ]}>
                  <AppText numberOfLines={1} style={[styles.fieldText, isSelected && { color: colors.accent }]}>
                    {option.label}
                  </AppText>
                  {isSelected && <Ionicons name="checkmark" size={18} color={colors.accent} />}
                </SilentPressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  field: { minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldText: { flex: 1 },
  panel: { borderTopWidth: StyleSheet.hairlineWidth, padding: 8, gap: 6 },
  list: { maxHeight: 220 },
  option: { minHeight: 44, paddingHorizontal: 10, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { padding: 10 },
});
