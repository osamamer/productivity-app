import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

/** A task's check mark: the box pops and the check is drawn when the task is completed. */
export function TaskCheckbox({ checked, color, uncheckedColor = color, size = 18, round = false }: {
  checked: boolean;
  color: string;
  uncheckedColor?: string;
  size?: number;
  round?: boolean;
}) {
  const shownChecked = useRef(checked);
  const fill = useSharedValue(checked ? 1 : 0);
  const draw = useSharedValue(checked ? 1 : 0);
  const scale = useSharedValue(1);
  const checkSize = Math.round(size * 0.74);

  useEffect(() => {
    if (shownChecked.current === checked) return;
    shownChecked.current = checked;
    fill.set(withTiming(checked ? 1 : 0, { duration: 140 }));
    draw.set(checked
      ? withDelay(70, withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }))
      : withTiming(0, { duration: 100 }));
    if (checked) {
      scale.set(withSequence(
        withTiming(0.78, { duration: 70 }),
        withSpring(1, { stiffness: 420, damping: 13, mass: 0.6 }),
      ));
    }
  }, [checked, draw, fill, scale]);

  const boxStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.get(), transform: [{ scale: 0.4 + fill.get() * 0.6 }] }));
  const checkStyle = useAnimatedStyle(() => ({ width: draw.get() * checkSize }));
  const borderRadius = round ? size / 2 : 2;

  return (
    <Reanimated.View
      style={[styles.box, { width: size, height: size, borderRadius, borderColor: checked ? color : uncheckedColor }, boxStyle]}>
      <Reanimated.View style={[styles.fill, { borderRadius, backgroundColor: color }, fillStyle]} />
      <View style={{ width: checkSize, height: checkSize }}>
        <Reanimated.View style={[styles.check, { height: checkSize }, checkStyle]}>
          <Ionicons name="checkmark" size={checkSize} color="#FFFFFF" style={{ width: checkSize }} />
        </Reanimated.View>
      </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1.75, alignItems: 'center', justifyContent: 'center' },
  // Reaches under the border so no gap shows between the two.
  fill: { position: 'absolute', top: -1.75, right: -1.75, bottom: -1.75, left: -1.75 },
  check: { overflow: 'hidden' },
});
