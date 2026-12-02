import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { Box, Button, LinearProgress, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { pathService } from '../../../services/api/pathService';
import { projectService } from '../../../services/api/projectService';
import type { StatDefinition } from '../../../types/Stats';
import type { Checkpoint, Milestone } from '../../../types/Path';
import type { Task } from '../../../types/Task';
import { CheckpointEditor } from '../CheckpointEditor';
import { CheckpointTasks } from '../CheckpointTasks';
import { formFromCheckpoint } from '../checkpointDraft';
import { checkpointMetricText, shortDate } from '../milestoneText';
import type { StatOption } from '../pathDraft';
import { REINFORCE_LOW } from '../roadStyle';
import type { BuilderSelection } from './builderSelection';

interface Props {
    milestone: Milestone;
    checkpoint: Checkpoint;
    color: string;
    today: string;
    options: StatOption[];
    definitions: StatDefinition[];
    run: (action: () => Promise<unknown>, failure: string) => Promise<void>;
    onSelect: (selection: BuilderSelection) => void;
}

/** One step: what measures it, how far along it is, and its tasks. */
export function StepPanel({ milestone, checkpoint, color, today, options, definitions, run, onSelect }: Props) {
    const [tasks, setTasks] = useState<Task[]>([]);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const late = Boolean(checkpoint.projectedOn && checkpoint.targetDate && checkpoint.projectedOn > checkpoint.targetDate);
    const back = () => onSelect({ kind: 'destination', id: milestone.id });

    const loadTasks = useCallback(() => {
        projectService.getProjectTasks(milestone.projectId)
            .then(all => setTasks(all.filter(task => task.checkpointId === checkpoint.id)))
            .catch(loadError => console.error('Could not load the step tasks:', loadError));
    }, [milestone.projectId, checkpoint.id]);
    useEffect(loadTasks, [loadTasks]);

    return (
        <Box sx={{ display: 'grid', gap: 2 }}>
            <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={back} sx={{ justifySelf: 'start', textTransform: 'none', ml: -1 }}>
                {milestone.name}
            </Button>
            <Typography variant="overline" color="text.secondary" sx={{ mt: -1.5 }}>Step</Typography>
            <Box sx={{ display: 'grid', gap: 0.75 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Typography fontWeight={700}>{checkpoint.reachedOn ? `✓ Reached ${shortDate(checkpoint.reachedOn)}` : checkpointMetricText(checkpoint)}</Typography>
                    <Typography variant="body2" color="text.secondary">{Math.round(checkpoint.progress * 100)}%</Typography>
                </Box>
                <LinearProgress variant="determinate" value={checkpoint.progress * 100} aria-label={`${checkpoint.name} progress`}
                                sx={{ height: 6, borderRadius: 3, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { background: color } }} />
                {!checkpoint.reachedOn && (
                    <Typography variant="body2" sx={{ color: late ? REINFORCE_LOW : 'text.secondary' }}>
                        {checkpoint.projectedOn ? `At recent pace: ${shortDate(checkpoint.projectedOn)}${late ? ', after its date' : ''}` : 'No recent progress to project from'}
                    </Typography>
                )}
            </Box>
            <CheckpointEditor key={checkpoint.id} initial={formFromCheckpoint(checkpoint)} options={options} definitions={definitions}
                              submitLabel="Save step" onCancel={back}
                              onSubmit={draft => run(() => pathService.updateCheckpoint(checkpoint.projectId, checkpoint.id, draft, today), 'Could not save the step')} />
            <Box>
                <Typography variant="overline" color="text.secondary">Tasks for this step</Typography>
                <CheckpointTasks checkpointId={checkpoint.id} tasks={tasks} onChanged={() => { loadTasks(); void run(async () => undefined, 'Could not refresh the step'); }} />
            </Box>
            <Button color="error" sx={{ justifySelf: 'start', textTransform: 'none' }}
                    onClick={() => confirmRemove
                        ? run(async () => { await pathService.deleteCheckpoint(checkpoint.projectId, checkpoint.id); back(); }, 'Could not remove the step')
                        : setConfirmRemove(true)}>
                {confirmRemove ? 'Remove it for good' : 'Remove step'}
            </Button>
        </Box>
    );
}
