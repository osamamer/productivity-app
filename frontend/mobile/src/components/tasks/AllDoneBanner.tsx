import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { useAppTheme } from '@/providers/ThemeProvider';

/** Shown when every task of today is completed; the check pops in each time the banner appears. */
export function AllDoneBanner() {
  const { colors } = useAppTheme();
  const appear = useSharedValue(0);
  const pop = useSharedValue(0.4);

  useEffect(() => {
    appear.set(withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }));
    pop.set(withDelay(120, withSequence(
      withTiming(1.25, { duration: 220, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 160 }),
    )));
  }, [appear, pop]);

  const bannerStyle = useAnimatedStyle(() => ({
    opacity: appear.get(),
    transform: [{ translateY: (1 - appear.get()) * 10 }],
  }));
  const checkStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[styles.banner, { borderColor: `${colors.success}3D`, backgroundColor: `${colors.success}14` }, bannerStyle]}>
      <View style={styles.text}>
        <AppText variant="heading">All done now. Congrats!</AppText>
        <AppText color="muted">Today is cleared. Enjoy the rest of it.</AppText>
      </View>
      <Animated.View style={[styles.check, { backgroundColor: colors.success }, checkStyle]}>
        <Ionicons name="checkmark" size={22} color="#FFFFFF" />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  text: { flex: 1, gap: 2 },
  check: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
