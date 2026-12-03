import { createContext, type PropsWithChildren, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, withSequence, withTiming, type LayoutAnimationFunction } from 'react-native-reanimated';

export const COLLAPSE_DURATION_MS = 340;

export const GroupCollapseContext = createContext<ReadonlySet<string> | null>(null);

export function useTaskGroupCollapse() {
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(() => new Set());
  const [movingGroups, setMovingGroups] = useState<ReadonlySet<string> | null>(null);
  const [motionRequest, setMotionRequest] = useState(0);
  const pending = useRef<string[]>([]);

  useEffect(() => {
    if (!motionRequest) return;
    let settled: ReturnType<typeof setTimeout> | undefined;
    // Install the transitions on existing rows before changing their layout.
    const frame = requestAnimationFrame(() => {
      const toggles = pending.current.splice(0);
      setCollapsedGroupIds(previous => {
        const next = new Set(previous);
        for (const id of toggles) {
          if (next.has(id)) next.delete(id);
          else next.add(id);
        }
        return next;
      });
      settled = setTimeout(() => setMovingGroups(null), COLLAPSE_DURATION_MS + 100);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settled);
    };
  }, [motionRequest]);

  function toggleGroup(id: string) {
    pending.current.push(id);
    setMovingGroups(previous => new Set([...(previous ?? []), id]));
    setMotionRequest(request => request + 1);
  }

  return { collapsedGroupIds, movingGroups, toggleGroup };
}

const reveal: LayoutAnimationFunction = values => {
  'worklet';
  return {
    initialValues: { height: values.currentHeight },
    animations: {
      // Reanimated 4.5.1 can drop the last frame. Keep the final height for another frame.
      height: withSequence(
        withTiming(values.targetHeight, {
          duration: COLLAPSE_DURATION_MS,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
        }),
        withTiming(values.targetHeight, { duration: 1 }),
      ),
    },
  };
};

export function Collapsible({ expanded, groupId, children }: PropsWithChildren<{ expanded: boolean; groupId: string }>) {
  const moving = useContext(GroupCollapseContext)?.has(groupId);

  // Native layout supplies the height before paint. Keep the content mounted at full size and clip
  // its wrapper at the same rate as the rows below move, so it cannot draw over those rows.
  return (
    <Reanimated.View
      collapsable={false}
      layout={moving ? reveal : undefined}
      pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      style={[(!expanded || moving) && styles.clip, !expanded && styles.collapsed]}
    >
      <GroupCollapseContext.Provider value={null}>
        <View style={expanded ? styles.content : styles.collapsedContent}>{children}</View>
      </GroupCollapseContext.Provider>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  collapsed: { height: 0 },
  content: { flexShrink: 0 },
  // In the flow, the wrapper's zero height would stack every row at the top while it closes.
  collapsedContent: { position: 'absolute', top: 0, left: 0, right: 0 },
});
