import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, IconButton } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { addDays, addMinutes, format, parseISO } from 'date-fns';
import { useGlobalTasks } from '../../../hooks/useGlobalTasks';
import { useDefaultTaskTime } from '../../../hooks/useDefaultTaskTime';
import { useNow } from '../../../hooks/useActivityTimer';
import { usePomodoro } from '../../../hooks/usePomodoro';
import { taskService } from '../../../services/api/taskService';
import { plannedForTomorrowText, plannedNotice } from '../../../services/plannedNotice';
import { atDefaultTaskTime } from '../../../../../shared/whenDraft';
import type { NudgeState } from '../../../types/Nudge';
import type { TaskUpdate } from '../../../types/Task';
import { useHomeDisplayDay } from '../../../pages/home/useHomeDisplayDay';
import { olderHomeTasks } from '../../../pages/home/homeTaskBuckets';
import { isScheduledForHomeDay } from '../../../pages/home/homeTaskDates';
import { tasksFadeBack } from '../../../pages/home/homeMotion';
import { NudgeCardShell } from '../../nudges/NudgeCardShell';
import { useNudgeAction } from '../../nudges/useNudgeAction';
import { attentionQueue, AttentionItem, homeAttention } from './attentionModel';
import { attentionText } from './attentionText';
import { attentionClosed, closeAttention, hiddenAttention, hideAttention } from './attentionDismissals';
import { useOpenThreads } from './useOpenThreads';

const NOTHING_DELETED: ReadonlySet<string> = new Set();
const SCHEDULE_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

/**
 * One thing on Home worth a look, above the task input: an important task left from an earlier
 * day, a thread that wants attention, a task starting soon or one that keeps moving. Next passes
 * over it for another; closing the card hides every suggestion for today. `waiting` keeps it back while another card
 * (the morning question, a nudge, last night's follow-up) is speaking.
 */
export function HomeAttention({ waiting, nudges }: { waiting: boolean; nudges: NudgeState | null }) {
    const navigate = useNavigate();
    const { pastTasks, todayTasks, replaceTaskInState } = useGlobalTasks({ homeMode: true });
    const { homeDisplayDayKey: date, homeDayEndHour } = useHomeDisplayDay();
    const { activePomodoro } = usePomodoro();
    const defaultTaskTime = useDefaultTaskTime();
    const threads = useOpenThreads();
    const now = useNow(true, 60_000);
    const { busy, failed, run } = useNudgeAction();
    const [hidden, setHidden] = useState(() => ({ date, ids: hiddenAttention(date) }));
    const [passed, setPassed] = useState<string[]>([]);
    const [closedOn, setClosedOn] = useState(() => (attentionClosed(date) ? date : null));
    if (hidden.date !== date) {
        setHidden({ date, ids: hiddenAttention(date) });
        setClosedOn(attentionClosed(date) ? date : null);
    }

    const items = useMemo(() => homeAttention({
        now: new Date(now),
        homeDayKey: date,
        olderTasks: olderHomeTasks(pastTasks, date, homeDayEndHour, NOTHING_DELETED),
        todayTasks: todayTasks.filter(task => isScheduledForHomeDay(task, date, homeDayEndHour)),
        postponed: nudges?.postponedTasks ?? [],
        threads,
        skipTaskIds: new Set((nudges?.recent ?? []).filter(nudge => nudge.date === nudges?.date).map(nudge => nudge.subject)),
        dismissed: new Set(hidden.date === date ? hidden.ids : []),
    }), [date, hidden, homeDayEndHour, now, nudges, pastTasks, threads, todayTasks]);

    const queue = attentionQueue(items, passed);
    const item = queue[0];
    if (closedOn === date || waiting || activePomodoro?.active || !item) return null;

    const hide = (target: AttentionItem) => setHidden({ date, ids: hideAttention(date, target.id) });
    const close = () => {
        closeAttention(date);
        setClosedOn(date);
    };
    const next = () => setPassed(previous => [...previous.filter(id => id !== item.id), item.id]);
    const update = (taskId: string, updates: TaskUpdate, done?: () => void) => run(async () => {
        replaceTaskInState(taskId, await taskService.updateTask(taskId, updates));
        hide(item);
        done?.();
    });

    const actions = () => {
        switch (item.kind) {
            case 'overdue': {
                const kept = item.task.scheduledPerformDateTime?.slice(11, 16);
                const time = kept && kept !== '00:00' ? kept : defaultTaskTime;
                const tomorrow = atDefaultTaskTime(format(addDays(parseISO(date), 1), 'yyyy-MM-dd'), defaultTaskTime);
                return (
                    <>
                        <Button size="small" variant="outlined" disabled={busy}
                                onClick={() => void update(item.task.taskId, { scheduledPerformDateTime: `${date}T${time}:00` })}>
                            Do it today
                        </Button>
                        <Button size="small" disabled={busy} onClick={() => void update(item.task.taskId, { scheduledPerformDateTime: tomorrow },
                                    () => plannedNotice.show(plannedForTomorrowText(item.task.name, tomorrow)))}>
                            Plan it for tomorrow
                        </Button>
                    </>
                );
            }
            case 'dueSoon': {
                const later = format(addMinutes(parseISO(item.task.scheduledPerformDateTime as string), 60), SCHEDULE_FORMAT);
                return (
                    <Button size="small" variant="outlined" disabled={busy}
                            onClick={() => void update(item.task.taskId, { scheduledPerformDateTime: later })}>
                        An hour later
                    </Button>
                );
            }
            case 'postponed':
                return (
                    <Button size="small" variant="outlined" disabled={busy}
                            onClick={() => void update(item.taskId, { scheduledPerformDateTime: '' })}>
                        Take its date off
                    </Button>
                );
            case 'thread':
                return (
                    <Button size="small" variant="outlined" onClick={() => navigate('/mental-threads')}>Open threads</Button>
                );
        }
    };

    const { title, text, why } = attentionText(item);
    return (
        <Box
            key={item.id}
            role="region"
            aria-label="Worth a look"
            sx={{
                animation: `${tasksFadeBack} 240ms ease-out`,
                '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
        >
            <NudgeCardShell
                title={title}
                text={text}
                why={why}
                failed={failed}
                aside={(
                    <IconButton size="small" aria-label="Hide all for today" title="Hide all for today" onClick={close} sx={{ mt: -0.5, mr: -1 }}>
                        <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                )}
            >
                {actions()}
                {queue.length > 1 && (
                    <Button size="small" disabled={busy} onClick={next} sx={{ ml: 'auto' }}>
                        Next ({queue.length - 1} more)
                    </Button>
                )}
            </NudgeCardShell>
        </Box>
    );
}
