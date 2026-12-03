import type { Nudge, NudgeState } from '../../types/Nudge';
import { PathNudge } from './PathNudge';
import { TaskNudge } from './TaskNudge';

/** Today's unanswered nudge on Home, if there is one. */
export function NudgeCard({ state }: { state: NudgeState }) {
    const open: Nudge | undefined = state.recent.filter(nudge => nudge.date === state.date && nudge.response === null).pop();
    if (!open) return null;
    return open.kind === 'PATH'
        ? <PathNudge key={open.subject} nudge={open} />
        : <TaskNudge key={`${open.kind}:${open.subject}`} nudge={open} />;
}
