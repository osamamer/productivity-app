import { Box, Button, Typography } from '@mui/material';
import type { PathRoad } from '../../../types/Path';
import type { BuilderSelection } from './builderSelection';

/** Shown when nothing is selected: what is left to set up, or how to edit the road. */
export function StartGuide({ road, onSelect }: { road: PathRoad; onSelect: (selection: BuilderSelection) => void }) {
    const hasStats = road.path.signal.inputs.length > 0;
    const hasDestinations = road.milestones.length > 0;
    if (hasStats && hasDestinations) {
        return (
            <Box sx={{ display: 'grid', gap: 1 }}>
                <Typography variant="overline" color="text.secondary">Your road</Typography>
                <Typography variant="body2" color="text.secondary">
                    Click the road to add a destination where you want to arrive. Select a ring, a tick or a signal input to edit it here.
                </Typography>
            </Box>
        );
    }
    const steps = [
        { done: true, title: 'Name and colour', body: 'Done. Change them above any time.' },
        { done: hasStats, title: 'What shows you’re on this path?', body: 'Pick stats you already log. Each week they light the road.',
            action: <Button size="small" variant="contained" sx={{ textTransform: 'none', mt: 1 }} onClick={() => onSelect({ kind: 'input', index: null })}>Add a signal input</Button> },
        { done: hasDestinations, title: 'Where is it going?', body: 'Click the road where you want to arrive to place your first destination. Click near Someday if there is no date yet.' },
    ];
    const current = steps.findIndex(step => !step.done);
    return (
        <Box sx={{ display: 'grid', gap: 1.25 }}>
            <Typography variant="overline" color="text.secondary">Set up your road</Typography>
            {steps.map((step, index) => (
                <Box key={step.title} sx={{ display: 'grid', gridTemplateColumns: '26px 1fr', gap: 1.25, p: 1.25, borderRadius: 2, border: 1,
                    borderColor: index === current ? 'primary.main' : 'divider', opacity: index > current && current !== -1 ? 0.6 : 1 }}>
                    <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '0.75rem', fontWeight: 800,
                        bgcolor: step.done ? 'success.main' : index === current ? 'primary.main' : 'action.hover',
                        color: step.done || index === current ? 'common.white' : 'text.secondary' }}>
                        {step.done ? '✓' : index + 1}
                    </Box>
                    <Box>
                        <Typography variant="body2" fontWeight={700}>{step.title}</Typography>
                        <Typography variant="body2" color="text.secondary">{step.body}</Typography>
                        {!step.done && index === current && step.action}
                    </Box>
                </Box>
            ))}
        </Box>
    );
}
