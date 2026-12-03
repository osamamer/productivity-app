import { ComponentProps, useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextLayoutLine, type ViewStyle } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useAppTheme } from '@/providers/ThemeProvider';
import { AppText } from '../ui/AppText';

const STRIKE_DURATION_MS = 320;
const COMPLETED_OPACITY = 0.52;
const RTL_FIRST_LETTER = /^[^A-Za-zÀ-֏]*[֐-ࣿיִ-ﻼ]/;

function StrikeLine({ line, index, count, progress, color, rightToLeft }: {
  line: TextLayoutLine;
  index: number;
  count: number;
  progress: SharedValue<number>;
  color: string;
  rightToLeft: boolean;
}) {
  // The stroke finishes one text line before it starts the next.
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.min(1, Math.max(0, progress.get() * count - index)) }],
  }));
  return (
    <Reanimated.View
      pointerEvents="none"
      style={[styles.line, {
        left: line.x,
        top: line.y + line.height * 0.54,
        width: line.width,
        backgroundColor: color,
        transformOrigin: rightToLeft ? 'right' : 'left',
      }, animatedStyle]}
    />
  );
}

/** A task name that fades and is struck through, line by line, when `completed` turns on. */
export function StrikeThroughText({ completed, children, numberOfLines = 2, containerStyle, style, ...props }: Omit<ComponentProps<typeof AppText>, 'children'> & {
  completed: boolean;
  children: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const [lines, setLines] = useState<TextLayoutLine[]>([]);
  const progress = useSharedValue(completed ? 1 : 0);
  const opacity = useDerivedValue(() => 1 - progress.get() * (1 - COMPLETED_OPACITY));

  useEffect(() => {
    progress.set(withTiming(completed ? 1 : 0, {
      duration: completed ? STRIKE_DURATION_MS : STRIKE_DURATION_MS / 2,
      easing: Easing.inOut(Easing.quad),
    }));
  }, [completed, progress]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  // Plain text decoration covers the time before the lines are measured, and platforms that never report them.
  const measured = lines.length > 0;

  return (
    <View style={containerStyle}>
      <Reanimated.View style={fadeStyle}>
        <AppText
          {...props}
          numberOfLines={numberOfLines}
          onTextLayout={event => setLines(event.nativeEvent.lines.slice(0, numberOfLines))}
          style={[style, completed && !measured && styles.struck]}>
          {children}
        </AppText>
        {lines.map((line, index) => (
          <StrikeLine
            key={index}
            line={line}
            index={index}
            count={lines.length}
            progress={progress}
            color={colors.text}
            rightToLeft={RTL_FIRST_LETTER.test(children)}
          />
        ))}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', height: 1.5, borderRadius: 1 },
  struck: { textDecorationLine: 'line-through' },
});
