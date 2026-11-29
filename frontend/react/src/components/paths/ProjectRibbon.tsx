import { Box, Paper, Typography } from '@mui/material';
import type { Milestone } from '../../types/Path';
import { checkpointLabel, shortDate } from './milestoneText';
import { REINFORCE_LOW } from './roadStyle';
import { paceText, planText, ribbonLayout } from './ribbonLayout';

interface Props {
    milestone: Milestone;
    color: string;
    today: string;
    onOpen: () => void;
}

const LINE_TOP = 34;

/** The active project as a line of its checkpoints, with today, the target, progress against plan and pace. */
export function ProjectRibbon({ milestone, color, today, onOpen }: Props) {
    const ribbon = ribbonLayout(milestone, today);
    const plan = planText(milestone, ribbon);
    const pin = (x: number) => ({ position: 'absolute' as const, left: `${x * 100}%`, transform: 'translateX(-50%)' });
    return (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }} component="section" aria-label="Active project">
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <Box>
                    <Typography variant="overline" color="text.secondary">Active project</Typography>
                    <Typography variant="h6" fontWeight={750} sx={{ cursor: 'pointer' }} onClick={onOpen}>{milestone.name}</Typography>
                </Box>
                <Typography fontWeight={700}>{Math.round(milestone.progress * 100)}%{plan ? ` · ${plan}` : ''}</Typography>
            </Box>
            <Box aria-label="Checkpoint timeline" role="group" sx={{ position: 'relative', height: 92, mx: 2, mt: 2 }}>
                <Box sx={{ position: 'absolute', left: 0, right: 0, top: LINE_TOP, height: 4, borderRadius: 2, bgcolor: 'action.hover' }} />
                <Box sx={{ position: 'absolute', left: 0, top: LINE_TOP, height: 4, borderRadius: 2, background: color,
                    width: `${(ribbon.targetX ?? ribbon.todayX) * milestone.progress * 100}%` }} />
                <Box sx={{ ...pin(ribbon.todayX), top: LINE_TOP - 14, bottom: 30, width: 2, bgcolor: 'text.primary', opacity: 0.5 }} />
                <Typography variant="caption" sx={{ ...pin(ribbon.todayX), top: 0, fontWeight: 700 }}>Today</Typography>
                {ribbon.checkpoints.map(({ checkpoint, x }) => (
                    <Box key={checkpoint.id} title={checkpointLabel(checkpoint)} aria-label={checkpointLabel(checkpoint)} role="img"
                         sx={{ ...pin(x), top: LINE_TOP - 5, width: 14, height: 14, borderRadius: '50%', border: 2, borderColor: color,
                             bgcolor: checkpoint.reachedOn ? color : 'background.paper' }} />
                ))}
                {ribbon.targetX !== null && milestone.targetDate && (
                    <>
                        <Box sx={{ ...pin(ribbon.targetX), top: LINE_TOP - 9, width: 22, height: 22, borderRadius: '50%', border: 3, borderColor: color }} />
                        <Typography variant="caption" sx={{ ...pin(ribbon.targetX), top: LINE_TOP + 18, whiteSpace: 'nowrap' }}>
                            {shortDate(milestone.targetDate)}
                        </Typography>
                    </>
                )}
                {ribbon.paceX !== null && milestone.projectedOn && (
                    <>
                        <Box sx={{ ...pin(ribbon.paceX), top: LINE_TOP - 3, width: 10, height: 10, borderRadius: '50%', border: 2, borderColor: REINFORCE_LOW, bgcolor: 'background.paper' }} />
                        <Typography variant="caption" sx={{ ...pin(ribbon.paceX), top: LINE_TOP + 36, color: REINFORCE_LOW, whiteSpace: 'nowrap' }}>
                            {shortDate(milestone.projectedOn)}
                        </Typography>
                    </>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ position: 'absolute', left: 0, top: LINE_TOP + 18, transform: 'translateX(-50%)' }}>
                    {shortDate(ribbon.start)}
                </Typography>
            </Box>
            <Typography variant="body2" sx={{ color: milestone.projectedOn && ribbon.paceX !== null ? REINFORCE_LOW : 'text.secondary' }}>
                {paceText(milestone, date => shortDate(date))}
            </Typography>
            <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5, display: 'grid', gap: 0.5 }}>
                {[...ribbon.checkpoints.map(item => item.checkpoint), ...ribbon.undated].map(checkpoint => (
                    <Typography key={checkpoint.id} component="li" variant="body2">{checkpointLabel(checkpoint)}</Typography>
                ))}
            </Box>
        </Paper>
    );
}
