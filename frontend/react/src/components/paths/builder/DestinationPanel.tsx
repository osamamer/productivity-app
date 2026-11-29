import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, ButtonBase, IconButton, LinearProgress, TextField, Tooltip, Typography } from '@mui/material';
import { addMonths, format } from 'date-fns';
import { useState } from 'react';
import { pathService } from '../../../services/api/pathService';
import type { StatDefinition } from '../../../types/Stats';
import type { Milestone } from '../../../types/Path';
import { AppDateField } from '../../input/AppPickerFields';
import { CheckpointEditor } from '../CheckpointEditor';
import { newCheckpointForm } from '../checkpointDraft';
import { checkpointMetricText, shortDate } from '../milestoneText';
import type { StatOption } from '../pathDraft';
import { REINFORCE_LOW } from '../roadStyle';
import { paceText, planText, ribbonLayout } from '../ribbonLayout';
import type { BuilderSelection } from './builderSelection';

interface Props {
    pathId: string;
    milestone: Milestone;
    upNext: boolean;
    color: string;
    today: string;
    options: StatOption[];
    definitions: StatDefinition[];
    run: (action: () => Promise<unknown>, failure: string) => Promise<void>;
    onSelect: (selection: BuilderSelection) => void;
}

/** A destination: its name, when to arrive, whether it is reached, and the steps along the way. */
export function DestinationPanel({ pathId, milestone, upNext, color, today, options, definitions, run, onSelect }: Props) {
    const [name, setName] = useState(milestone.name);
    const [addingStep, setAddingStep] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const ribbon = ribbonLayout(milestone, today);
    const plan = planText(milestone, ribbon);
    const late = Boolean(milestone.projectedOn && milestone.targetDate && milestone.projectedOn > milestone.targetDate);
    const save = (draft: Parameters<typeof pathService.updateMilestone>[2], failure = 'Could not save the destination') =>
        run(() => pathService.updateMilestone(pathId, milestone.id, draft, today), failure);

    const saveName = () => {
        const trimmed = name.trim();
        if (!trimmed) return setName(milestone.name);
        if (trimmed !== milestone.name) void save({ name: trimmed });
    };

    return (
        <Box sx={{ display: 'grid', gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="overline" color="text.secondary">Destination</Typography>
                {upNext && !milestone.done && <Typography variant="caption" sx={{ fontWeight: 700, color, px: 1, py: 0.25, borderRadius: 999, bgcolor: 'action.hover' }}>Heading here now</Typography>}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Tooltip title={milestone.done ? `Reached ${milestone.doneOn ? shortDate(milestone.doneOn) : ''} · click to undo` : 'Mark reached'}>
                    <IconButton aria-label={milestone.done ? 'Mark not reached' : 'Mark reached'} aria-pressed={milestone.done}
                                onClick={() => save({ done: !milestone.done })} sx={{ color: milestone.done ? color : 'text.secondary' }}>
                        {milestone.done ? <CheckCircleRoundedIcon /> : <RadioButtonUncheckedRoundedIcon />}
                    </IconButton>
                </Tooltip>
                <TextField label="Name" size="small" fullWidth value={name} inputProps={{ maxLength: 120 }}
                           onChange={event => setName(event.target.value)} onBlur={saveName}
                           onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }} />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <AppDateField label="Arrive by" value={milestone.targetDate ?? ''} fullWidth={false} sx={{ flex: '1 1 170px' }}
                              onChange={date => { if (date !== (milestone.targetDate ?? '')) void save({ targetDate: date || null }); }} />
                <Button sx={{ textTransform: 'none', fontWeight: 700 }}
                        onClick={() => save({ targetDate: milestone.targetDate ? null : format(addMonths(new Date(`${today}T12:00:00`), 6), 'yyyy-MM-dd') })}>
                    {milestone.targetDate ? 'Move to Someday' : 'Give it a date'}
                </Button>
            </Box>

            {!milestone.done && (
                <Box sx={{ display: 'grid', gap: 0.75 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                        <Typography fontWeight={700}>{Math.round(milestone.progress * 100)}% there</Typography>
                        {plan && <Typography variant="body2" color="text.secondary">{plan}</Typography>}
                    </Box>
                    <LinearProgress variant="determinate" value={milestone.progress * 100} aria-label={`${milestone.name} progress`}
                                    sx={{ height: 6, borderRadius: 3, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { background: color } }} />
                    <Typography variant="body2" sx={{ color: late ? REINFORCE_LOW : 'text.secondary' }}>{paceText(milestone, shortDate)}</Typography>
                </Box>
            )}

            <Box sx={{ display: 'grid', gap: 1 }}>
                <Typography variant="overline" color="text.secondary">Steps along the way</Typography>
                {milestone.checkpoints.length === 0 && !addingStep && (
                    <Typography variant="body2" color="text.secondary">
                        Steps are measured by a stat, like 80k words by New Year. They show as ticks on the road.
                    </Typography>
                )}
                {milestone.checkpoints.map(checkpoint => (
                    <ButtonBase key={checkpoint.id} onClick={() => onSelect({ kind: 'step', id: checkpoint.id, destinationId: milestone.id })}
                                aria-label={`Open step ${checkpoint.name}`}
                                sx={{ display: 'grid', gap: 0.5, textAlign: 'left', p: 1.25, borderRadius: 2, border: 1, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                            <Typography variant="body2" fontWeight={700}>{checkpoint.reachedOn ? '✓ ' : ''}{checkpoint.name}</Typography>
                            <Typography variant="caption" color="text.secondary">{checkpoint.targetDate ? shortDate(checkpoint.targetDate) : 'no date'}</Typography>
                        </Box>
                        <LinearProgress variant="determinate" value={checkpoint.progress * 100}
                                        sx={{ height: 5, borderRadius: 3, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { background: color } }} />
                        <Typography variant="caption" color="text.secondary">
                            {checkpoint.metric.statName ?? 'Deleted stat'}: {checkpointMetricText(checkpoint)}
                            {checkpoint.taskCount > 0 ? ` · ${checkpoint.completedTaskCount} of ${checkpoint.taskCount} tasks` : ''}
                        </Typography>
                    </ButtonBase>
                ))}
                {addingStep ? (
                    <CheckpointEditor initial={newCheckpointForm(options[0]?.definition, milestone.checkpoints[0]?.metric.countFrom ?? today)}
                                      options={options} definitions={definitions} submitLabel="Add step" onCancel={() => setAddingStep(false)}
                                      onSubmit={async draft => {
                                          await run(() => pathService.createCheckpoint(milestone.projectId, draft, today), 'Could not add the step');
                                          setAddingStep(false);
                                      }} />
                ) : (
                    <Button size="small" startIcon={<AddRoundedIcon />} disabled={options.length === 0} onClick={() => setAddingStep(true)}
                            sx={{ justifySelf: 'start', textTransform: 'none' }}>
                        Add a step
                    </Button>
                )}
                {options.length === 0 && <Typography variant="caption" color="text.secondary">Steps are measured by stats; create one on the Statistics page first.</Typography>}
            </Box>

            <Button color="error" sx={{ justifySelf: 'start', textTransform: 'none' }}
                    onClick={() => confirmRemove
                        ? run(async () => { await pathService.deleteMilestone(pathId, milestone.id); onSelect({ kind: 'none' }); }, 'Could not remove the destination')
                        : setConfirmRemove(true)}>
                {confirmRemove ? 'Remove it and its steps' : 'Remove destination'}
            </Button>
        </Box>
    );
}
