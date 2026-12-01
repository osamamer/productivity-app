import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, ButtonBase, Paper, Typography } from '@mui/material';
import type { PathRoad } from '../../../types/Path';
import { shortDate } from '../milestoneText';
import { recentStrength } from '../pathsSummary';
import { reinforcementColor } from '../roadStyle';
import { achievedText, targetSummary } from '../signalText';
import { StrengthBars } from '../StrengthBars';
import type { BuilderSelection } from './builderSelection';

const RECENT_WEEKS = 8;

/** The path's signal across the top: one chip per signal input with its target and recent weeks. */
export function SignalBand({ road, selection, onSelect }: { road: PathRoad; selection: BuilderSelection; onSelect: (selection: BuilderSelection) => void }) {
    const { path } = road;
    const weeks = road.weeks.slice(-RECENT_WEEKS);
    const recent = recentStrength(road.weeks);
    const inputs = path.signal.inputs;
    return (
        <Paper variant="outlined" component="section" aria-label="Signal"
               sx={{ borderRadius: 3.5, px: 1.75, py: 1.5, display: 'flex', flexWrap: 'wrap', gap: '10px 14px', alignItems: 'center' }}>
            <Box sx={{ mr: 0.5, minWidth: 0 }}>
                <Typography variant="body2" fontWeight={700}>Signal</Typography>
                <Typography variant="caption" color="text.secondary">
                    {inputs.length ? 'What shows you’re on this path, week by week' : 'Pick the stats that show you’re on this path'}
                </Typography>
            </Box>
            {inputs.map((input, index) => {
                const selected = selection.kind === 'input' && selection.index === index;
                return (
                    <ButtonBase key={input.id} onClick={() => onSelect({ kind: 'input', index })} aria-label={`Edit ${input.statName ?? 'deleted stat'}`}
                                sx={{ display: 'grid', gridTemplateColumns: 'auto 56px', gap: '2px 12px', alignItems: 'end', textAlign: 'left', px: 1.4, py: 0.9,
                                    borderRadius: 2.75, border: 1, borderColor: selected ? path.color : 'divider', '&:hover': { bgcolor: 'action.hover' } }}>
                        <Typography variant="body2" fontWeight={700}>{input.statName ?? 'Deleted stat'}</Typography>
                        <Box sx={{ gridRow: '1 / span 2', gridColumn: 2 }}>
                            <StrengthBars color={path.color} height={26} label={`${input.statName ?? 'Deleted stat'} by week`}
                                          bars={weeks.map(week => ({ key: week.weekStart, strength: week.inputs[index]?.score ?? 0,
                                              label: `Week of ${shortDate(week.weekStart)}: ${achievedText(input, week.inputs[index]?.achieved ?? 0, week.elapsedDays)}` }))} />
                        </Box>
                        <Typography variant="caption" color="text.secondary">{targetSummary(input)}</Typography>
                    </ButtonBase>
                );
            })}
            <Button size="small" startIcon={<AddRoundedIcon />} onClick={() => onSelect({ kind: 'input', index: null })}
                    sx={{ textTransform: 'none', fontWeight: 600, border: 1, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 2.5, px: 1.25 }}>
                Add a signal input
            </Button>
            {inputs.length > 0 && (
                <Box component="span" title="Last 4 weeks" sx={{ ml: 'auto', fontSize: '0.72rem', fontWeight: 800, px: 1.1, py: 0.4, borderRadius: 999,
                    color: '#0b0c10', background: reinforcementColor(recent) ?? 'rgba(128,128,128,.25)' }}>
                    Last 4 weeks · {Math.round(recent * 100)}%
                </Box>
            )}
        </Paper>
    );
}
