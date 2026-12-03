import { createContext, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Reanimated, {
  Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type LayoutAnimationFunction,
} from 'react-native-reanimated';

import { COLLAPSE_DURATION_MS, GroupCollapseContext } from '@/components/ui/Collapsible';
import { COMPLETION_SETTLE_MS } from '../../../../shared/settlingCompletions';

export const ROW_MOVE_DURATION_MS = 440;
const FADE_OUT_DURATION_MS = 100;
const ARRIVED_FRAMES = 8;

/** Whether a completion change is moving rows right now. */
export const RowsMovingContext = createContext(false);

/**
 * Wraps a row, a group or a section below them, so it slides when a completion or group toggle moves it. (LayoutAnimation,
 * behind `animateLayout`, does nothing on Android.)
 *
 * - Only the position is animated; the size is final from the first frame. Animating heights is what used to draw an
 *   opening group's tasks over the rows below it.
 * - It is inactive outside these interactions, so dragging and loading lay out directly.
 * - The transition must be in place one render before the move, which is why rows are held for a moment after a tap.
 * - Removing a transition while it runs freezes the row halfway, so each row keeps it until its own slide is over.
 */
export function RowMotion({ leaving = false, groupId, style, children }: PropsWithChildren<{
  /** The row is about to be removed: fade it out while it is held. */
  leaving?: boolean;
  groupId?: string;
  style?: StyleProp<ViewStyle>;
}>) {
  const completing = useContext(RowsMovingContext);
  const movingGroups = useContext(GroupCollapseContext);
  const movingGroup = movingGroups !== null && (!groupId || !movingGroups.has(groupId));
  const moving = completing || movingGroup;
  const sliding = useSharedValue(false);
  const [active, setActive] = useState(moving);
  if (moving && !active) setActive(true);

  useEffect(() => {
    if (moving || !active) return;
    const check = setInterval(() => { if (!sliding.get()) setActive(false); }, 100);
    return () => clearInterval(check);
  }, [active, moving, sliding]);

  const slide = useMemo((): LayoutAnimationFunction => values => {
    'worklet';
    sliding.set(true);
    const config = { duration: movingGroup ? COLLAPSE_DURATION_MS : ROW_MOVE_DURATION_MS, easing: Easing.bezier(0.4, 0, 0.2, 1) };
    return {
      initialValues: {
        originX: values.targetOriginX,
        originY: values.currentOriginY,
        width: values.targetWidth,
        height: values.targetHeight,
      },
      animations: {
        // Reanimated (4.5.1) drops the last frame of a layout transition, so a stall near its end would leave the row
        // short of its place. These steps keep the slide going for at least one frame each after it has arrived.
        originX: withSequence(
          withTiming(values.targetOriginX, config),
          ...Array.from({ length: ARRIVED_FRAMES }, () => withTiming(values.targetOriginX, { duration: 1 })),
        ),
        originY: withTiming(values.targetOriginY, config),
        width: withTiming(values.targetWidth, config),
        height: withTiming(values.targetHeight, config),
      },
      // Not finished means a newer slide took over, which reports for itself.
      callback: finished => { if (finished) sliding.set(false); },
    };
  }, [movingGroup, sliding]);

  const [fadesIn] = useState(completing);
  const opacity = useSharedValue(fadesIn ? 0 : 1);
  useEffect(() => {
    opacity.set(leaving
      // The check is drawn first; the row is gone when the hold ends.
      ? withDelay(COMPLETION_SETTLE_MS - FADE_OUT_DURATION_MS, withTiming(0, { duration: FADE_OUT_DURATION_MS }))
      : withTiming(1, { duration: 200 }));
  }, [leaving, opacity]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Reanimated.View collapsable={false} layout={active ? slide : undefined} style={style}>
      <Reanimated.View style={fadeStyle}>{children}</Reanimated.View>
    </Reanimated.View>
  );
}
