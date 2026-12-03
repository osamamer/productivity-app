import { useEffect, useState } from 'react';
import { Box, Chip, Typography } from '@mui/material';
import { desktopUsage, type UsageApp } from '../../services/desktop';
import { getDriftApps, saveDriftApps } from '../nudges/driftApps';

const DAYS = 7;
const MAX_APPS = 16;

/** Picks the apps that count as drifting, from what was used on this computer lately. */
export function DriftAppsPicker() {
    const [apps, setApps] = useState<UsageApp[]>([]);
    const [chosen, setChosen] = useState(getDriftApps);

    useEffect(() => {
        if (!desktopUsage?.getDailyTotals) return undefined;
        let cancelled = false;
        desktopUsage.getDailyTotals(Date.now() - DAYS * 24 * 60 * 60 * 1000, Date.now()).then(totals => {
            if (cancelled) return;
            const time = (id: string) => totals.days.reduce((sum, day) => sum + (day.apps[id] ?? 0), 0);
            const kept = getDriftApps();
            const rank = (app: UsageApp) => time(app.id) + (kept.includes(app.id) ? Number.MAX_SAFE_INTEGER / 2 : 0);
            setApps(Object.values(totals.apps).sort((a, b) => rank(b) - rank(a)).slice(0, MAX_APPS));
        }).catch(error => console.error('Could not load apps for nudges:', error));
        return () => { cancelled = true; };
    }, []);

    const toggle = (id: string) => {
        const next = chosen.includes(id) ? chosen.filter(other => other !== id) : [...chosen, id];
        saveDriftApps(next);
        setChosen(next);
    };
    return (
        <Box sx={{ textAlign: 'left' }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {apps.length > 0
                    ? 'Apps that count as drifting. Kept on this computer; websites inside a browser are not told apart.'
                    : 'Turn on screen time and use your computer for a while to choose which apps count as drifting.'}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {apps.map(app => (
                    <Chip key={app.id} label={app.name} aria-pressed={chosen.includes(app.id)}
                          color={chosen.includes(app.id) ? 'primary' : 'default'} onClick={() => toggle(app.id)} />
                ))}
            </Box>
        </Box>
    );
}
