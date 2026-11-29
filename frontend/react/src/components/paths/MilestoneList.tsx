import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, ButtonBase, LinearProgress, Paper, Typography } from '@mui/material';
import type { Milestone } from '../../types/Path';
import { activeMilestone } from './milestoneLayout';
import { milestoneSubtitle } from './milestoneText';

interface Props {
    milestones: Milestone[];
    color: string;
    onOpen: (milestone: Milestone | null) => void;
}

/** The path's milestones in order, each with its status and progress. */
export function MilestoneList({ milestones, color, onOpen }: Props) {
    const active = activeMilestone(milestones);
    return (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }} component="section" aria-label="Milestones">
            <Typography variant="h6" fontWeight={750}>Milestones</Typography>
            <Typography variant="body2" color="text.secondary">In order. The first one not done yet is up next: the road leads to it.</Typography>
            <Box sx={{ display: 'grid', gap: 1, mt: 1.5 }}>
                {milestones.map(milestone => (
                    <ButtonBase key={milestone.id} onClick={() => onOpen(milestone)} aria-label={`Open milestone ${milestone.name}`}
                                sx={{ display: 'block', textAlign: 'left', p: 1.25, borderRadius: 2, border: 1, borderColor: 'divider' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, alignItems: 'baseline' }}>
                            <Typography fontWeight={700}>{milestone.done ? '✓ ' : ''}{milestone.name}</Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                                {milestone === active ? 'Up next · ' : ''}{milestoneSubtitle(milestone)}
                            </Typography>
                        </Box>
                        <LinearProgress variant="determinate" value={milestone.progress * 100} aria-label={`${milestone.name} progress`}
                                        sx={{ mt: 0.75, height: 5, borderRadius: 3, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { background: color } }} />
                    </ButtonBase>
                ))}
                {milestones.length === 0 && (
                    <Typography variant="body2" color="text.secondary">No milestones yet. Add where this path is heading next.</Typography>
                )}
                <Button size="small" startIcon={<AddRoundedIcon />} sx={{ justifySelf: 'start', textTransform: 'none' }} onClick={() => onOpen(null)}>
                    Add a milestone
                </Button>
            </Box>
        </Paper>
    );
}
