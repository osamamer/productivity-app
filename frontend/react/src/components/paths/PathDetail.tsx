import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import type { Milestone, PathRoad } from '../../types/Path';
import { MilestoneList } from './MilestoneList';
import { activeMilestone } from './milestoneLayout';
import { PATH_ICON_COMPONENTS } from './pathIcons';
import { ProjectRibbon } from './ProjectRibbon';
import { SignalSection } from './SignalSection';

interface Props {
    road: PathRoad;
    today: string;
    onEdit: () => void;
    onOpenMilestone: (milestone: Milestone | null) => void;
}

/** One path: its signal, its milestones in order and the active project with its checkpoints and pace. */
export function PathDetail({ road, today, onEdit, onOpenMilestone }: Props) {
    const { path } = road;
    const Icon = PATH_ICON_COMPONENTS[path.icon] ?? PATH_ICON_COMPONENTS.mind;
    const active = activeMilestone(road.milestones);
    return (
        <Box sx={{ display: 'grid', gap: 2, maxWidth: 960, width: '100%', mx: 'auto' }}>
            <Box>
                <Button component={RouterLink} to="/paths" size="small" startIcon={<ArrowBackRoundedIcon />} sx={{ textTransform: 'none', ml: -1 }}>
                    All paths
                </Button>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                        <Icon sx={{ color: path.color, fontSize: 30 }} />
                        <Typography variant="h4" fontWeight={750} sx={{ letterSpacing: '-0.03em' }}>{path.name}</Typography>
                        {path.paused && <Typography color="text.secondary">paused</Typography>}
                    </Box>
                    <Button variant="outlined" size="small" onClick={onEdit} sx={{ textTransform: 'none' }}>Edit path</Button>
                </Box>
            </Box>
            <SignalSection road={road} />
            <MilestoneList milestones={road.milestones} color={path.color} onOpen={onOpenMilestone} />
            {active && <ProjectRibbon milestone={active} color={path.color} today={today} onOpen={() => onOpenMilestone(active)} />}
        </Box>
    );
}
