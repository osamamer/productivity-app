import { Box, Paper, Typography } from '@mui/material';
import type { PathRoad } from '../../types/Path';
import { shortDate } from './milestoneText';
import { recentStrength } from './pathsSummary';
import { reinforcementColor } from './roadStyle';
import { achievedText, targetSummary } from './signalText';
import { StrengthBars } from './StrengthBars';

const RECENT_WEEKS = 12;
const COMBINE_TEXT = {
    AVERAGE: 'The week’s strength is the weighted average of the inputs.',
    WEAKEST: 'The week’s strength is its weakest input.',
    ALL_MET: 'The week’s strength is the share of inputs met.',
} as const;

/** Each input with its target and recent weeks, and the combined strength. */
export function SignalSection({ road }: { road: PathRoad }) {
    const { path } = road;
    const weeks = road.weeks.slice(-RECENT_WEEKS);
    const current = weeks[weeks.length - 1];
    const recent = recentStrength(road.weeks);
    return (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }} component="section" aria-label="Signal">
            <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
                <Typography variant="h6" fontWeight={750}>Signal</Typography>
                <Box component="span" title="Last 4 weeks" sx={{
                    fontSize: '0.75rem', fontWeight: 800, px: 1, py: 0.25, borderRadius: 999, color: '#0b0c10',
                    background: reinforcementColor(recent) ?? 'rgba(128,128,128,.25)',
                }}>
                    Last 4 weeks · {Math.round(recent * 100)}%
                </Box>
            </Box>
            {path.signal.inputs.length > 1 && (
                <Typography variant="body2" color="text.secondary">{COMBINE_TEXT[path.signal.combineMethod]}</Typography>
            )}
            <Box sx={{ mt: 1.5 }}>
                <Typography variant="caption" color="text.secondary">Strength, last {weeks.length} weeks</Typography>
                <StrengthBars color={path.color} label="Combined strength by week" bars={weeks.map(week => ({
                    key: week.weekStart, label: `Week of ${shortDate(week.weekStart)}: ${Math.round(week.strength * 100)}%`, strength: week.strength,
                }))} />
            </Box>
            <Box sx={{ display: 'grid', gap: 2, mt: 2.5 }}>
                {path.signal.inputs.map((input, index) => (
                    <Box key={input.id} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '220px 1fr' }, gap: 1.5, alignItems: 'end' }}>
                        <Box>
                            <Typography fontWeight={700}>{input.statName ?? 'Deleted stat'}</Typography>
                            <Typography variant="body2" color="text.secondary">
                                {targetSummary(input)}{path.signal.inputs.length > 1 && path.signal.combineMethod === 'AVERAGE' ? ` · weight ${input.weight}` : ''}
                            </Typography>
                            {current && (
                                <Typography variant="body2">
                                    This week: {achievedText(input, current.inputs[index]?.achieved ?? 0, current.elapsedDays)}
                                </Typography>
                            )}
                        </Box>
                        <StrengthBars color={path.color} height={36} label={`${input.statName ?? 'Deleted stat'} by week`}
                                      bars={weeks.map(week => ({
                                          key: week.weekStart,
                                          label: `Week of ${shortDate(week.weekStart)}: ${achievedText(input, week.inputs[index]?.achieved ?? 0, week.elapsedDays)}`,
                                          strength: week.inputs[index]?.score ?? 0,
                                      }))} />
                    </Box>
                ))}
            </Box>
        </Paper>
    );
}
