import { FormEvent, useEffect, useState } from 'react';
import { Avatar, Box, Button, Chip, DialogContent, Stack, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import { Activity, ActivityInput } from '../../types/Activity';
import { desktopUsage, UsageApp } from '../../services/desktop';
import { CompactPopover } from '../CompactPopover';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { ActivityDetailsPanel } from './ActivityDetailsPanel';
import { CardAnchor } from './ActivityCard';
import { LeisureStartPanel } from './LeisureStartPanel';

const APPS_LOOKBACK_MS = 30 * 24 * 60 * 60_000;
const APPS_SHOWN = 16;

/** Apps used on this computer in the last month, most used first, with today's in case the report is unavailable. */
function useRecentApps(todayApps: UsageApp[]): UsageApp[] {
    const [recent, setRecent] = useState<UsageApp[] | null>(null);
    useEffect(() => {
        const now = Date.now();
        desktopUsage?.getDailyTotals?.(now - APPS_LOOKBACK_MS, now)
            .then(({ days, apps }) => {
                const totals = new Map<string, number>();
                for (const day of days) for (const [appId, ms] of Object.entries(day.apps)) totals.set(appId, (totals.get(appId) ?? 0) + ms);
                setRecent([...totals].sort((a, b) => b[1] - a[1]).flatMap(([appId]) => apps[appId] ? [apps[appId]] : []));
            })
            .catch(error => console.error('Could not read the apps used recently:', error));
    }, []);
    const seen = new Set((recent ?? []).map(app => app.id));
    return [...(recent ?? []), ...todayApps.filter(app => !seen.has(app.id))];
}

function AppChoices({ activity, activities, todayApps, activityByApp, onAssign }: {
    activity: Activity;
    activities: Activity[];
    todayApps: UsageApp[];
    activityByApp: Record<string, string>;
    onAssign: (appId: string, activityId: string | null) => void;
}) {
    const recent = useRecentApps(todayApps);
    const connected = recent.filter(app => activityByApp[app.id] === activity.id);
    const others = recent.filter(app => activityByApp[app.id] !== activity.id).slice(0, APPS_SHOWN);
    const nameOf = (activityId: string | undefined) => activities.find(item => item.id === activityId)?.name;
    return (
        <Box>
            <Typography variant="subtitle2" sx={{ textAlign: 'left' }}>Counts itself from</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, textAlign: 'left' }}>
                Time in these apps shows up here by itself. Nothing to log.
            </Typography>
            {recent.length === 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'left' }}>
                    Apps appear here once screen time has seen them.
                </Typography>
            )}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {[...connected, ...others].map(app => {
                    const on = activityByApp[app.id] === activity.id;
                    const elsewhere = !on ? nameOf(activityByApp[app.id]) : undefined;
                    return (
                        <Chip
                            key={app.id}
                            aria-pressed={on}
                            color={on ? 'primary' : 'default'}
                            variant={on ? 'filled' : 'outlined'}
                            avatar={<Avatar src={app.icon ?? undefined} alt="">{app.name.slice(0, 1)}</Avatar>}
                            label={elsewhere ? `${app.name} · ${elsewhere}` : app.name}
                            onClick={() => onAssign(app.id, on ? null : activity.id)}
                        />
                    );
                })}
            </Box>
        </Box>
    );
}

/**
 * An activity's settings: the apps that count towards it, its name and colour, and, tucked away,
 * a timer for things done away from the computer. Enter saves the name and closes.
 */
export function ActivityEditPopover({ activity, activities, anchor, screenTime, onClose, onSave, onDelete, onStartTimer }: {
    activity: Activity;
    activities: Activity[];
    anchor: CardAnchor;
    // Absent outside the desktop app, or while screen time is off.
    screenTime: { todayApps: UsageApp[]; activityByApp: Record<string, string>; assign: (appId: string, activityId: string | null) => void } | null;
    onClose: () => void;
    onSave: (input: ActivityInput) => void;
    onDelete: () => void;
    onStartTimer: (minutes: number) => Promise<void>;
}) {
    const [name, setName] = useState(activity.name);
    const [timing, setTiming] = useState(false);
    const { errorFor, touchAll } = useFieldErrors({ name: name.trim() ? '' : 'Give it a name' });

    const saveName = () => {
        if (name.trim() && name.trim() !== activity.name) onSave({ name: name.trim() });
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!touchAll()) return;
        saveName();
        onClose();
    };
    const close = () => {
        saveName();
        onClose();
    };

    return (
        <CompactPopover open onClose={close} anchorPosition={anchor} maxWidth="sm">
            <DialogContent>
                {timing ? (
                    <Stack spacing={1.5}>
                        <Typography variant="subtitle2" sx={{ textAlign: 'left' }}>Timer for {activity.name}</Typography>
                        <LeisureStartPanel defaultMinutes={0} onStart={onStartTimer} />
                        <Button size="small" onClick={() => setTiming(false)} sx={{ alignSelf: 'flex-start', textTransform: 'none' }}>Back</Button>
                    </Stack>
                ) : (
                    <Stack component="form" spacing={2.5} noValidate onSubmit={submit}>
                        <TextField
                            size="small"
                            label="Name"
                            value={name}
                            autoComplete="off"
                            onChange={event => setName(event.target.value)}
                            error={Boolean(errorFor('name'))}
                            helperText={errorFor('name')}
                            inputProps={{ maxLength: 60 }}
                        />
                        {screenTime && (
                            <AppChoices activity={activity} activities={activities} todayApps={screenTime.todayApps}
                                        activityByApp={screenTime.activityByApp} onAssign={screenTime.assign} />
                        )}
                        <ActivityDetailsPanel color={activity.color} onChange={color => onSave({ color })} />
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={onDelete} sx={{ textTransform: 'none' }}>
                                Delete
                            </Button>
                            <Button color="inherit" startIcon={<TimerOutlinedIcon />} onClick={() => setTiming(true)}
                                    sx={{ textTransform: 'none', color: 'text.secondary' }}>
                                Timer
                            </Button>
                            <Button type="submit" variant="contained" sx={{ ml: 'auto', textTransform: 'none' }}>Done</Button>
                        </Box>
                    </Stack>
                )}
            </DialogContent>
        </CompactPopover>
    );
}
