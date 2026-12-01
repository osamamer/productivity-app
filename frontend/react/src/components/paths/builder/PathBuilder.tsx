import { Alert, Box, Paper } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { pathService } from '../../../services/api/pathService';
import { statService } from '../../../services/api/statService';
import type { StatDefinition } from '../../../types/Stats';
import type { PathRoad } from '../../../types/Path';
import { activeMilestone } from '../milestoneLayout';
import { statOptions } from '../pathDraft';
import { timeScale } from '../roadLayout';
import { BuilderHeader } from './BuilderHeader';
import { BuilderRoad } from './BuilderRoad';
import type { BuilderSelection } from './builderSelection';
import { DestinationPanel } from './DestinationPanel';
import { SignalBand } from './SignalBand';
import { StartGuide } from './StartGuide';
import { SignalInputPanel } from './SignalInputPanel';
import { StepPanel } from './StepPanel';

interface Props {
    road: PathRoad;
    today: string;
    initialSelection: BuilderSelection;
    /** Reloads the overview after a change; the builder draws from it. */
    onChanged: () => Promise<void>;
    onDeleted: () => void;
}

/**
 * A path's own page, where it is set up and kept: its signal across the top, the road as the
 * editor (click to add destinations, drag to move them), and a side panel for what is selected.
 */
export function PathBuilder({ road, today, initialSelection, onChanged, onDeleted }: Props) {
    const [selection, setSelection] = useState<BuilderSelection>(initialSelection);
    const [definitions, setDefinitions] = useState<StatDefinition[]>(() => statService.getCachedDefinitions() ?? []);
    const [error, setError] = useState<string | null>(null);
    const options = useMemo(() => statOptions(definitions, statService.hasSecretStatsAccess()), [definitions]);
    const { path } = road;
    const scale = useMemo(() => {
        const current = road.weeks[road.weeks.length - 1];
        return current ? timeScale(current.weekStart, road.weeks.length) : null;
    }, [road.weeks]);

    useEffect(() => {
        statService.getDefinitions()
            .then(setDefinitions)
            .catch(loadError => console.error('Could not load stats for the path builder:', loadError));
    }, []);

    /** Runs a change, then reloads; a failure is shown above the road. */
    const run = async (action: () => Promise<unknown>, failure: string) => {
        setError(null);
        try {
            await action();
        } catch (actionError) {
            console.error(`${failure}:`, actionError);
            setError(actionError instanceof Error && actionError.message ? actionError.message : failure);
        }
        await onChanged().catch(reloadError => console.error('Could not reload the path:', reloadError));
    };

    const destination = selection.kind === 'destination' || selection.kind === 'step'
        ? road.milestones.find(milestone => milestone.id === (selection.kind === 'step' ? selection.destinationId : selection.id))
        : undefined;
    const checkpoint = selection.kind === 'step' ? destination?.checkpoints.find(item => item.id === selection.id) : undefined;
    const shared = { today, options, definitions, run, onSelect: setSelection };

    const addDestination = (date: string | null) => run(async () => {
        const created = await pathService.createMilestone(path.id, { name: 'New destination', targetDate: date }, today);
        setSelection({ kind: 'destination', id: created.id });
    }, 'Could not add the destination');

    let panel;
    if (selection.kind === 'input') panel = <SignalInputPanel key={`input-${selection.index}`} path={path} index={selection.index} {...shared} />;
    else if (checkpoint && destination) panel = <StepPanel key={checkpoint.id} milestone={destination} checkpoint={checkpoint} color={path.color} {...shared} />;
    else if (destination) panel = <DestinationPanel key={destination.id} pathId={path.id} milestone={destination} color={path.color}
                                                    upNext={destination === activeMilestone(road.milestones)} {...shared} />;
    else panel = <StartGuide road={road} onSelect={setSelection} />;

    return (
        <Box sx={{ display: 'grid', gap: 1.75, width: '100%', maxWidth: 1240, mx: 'auto' }}>
            <BuilderHeader path={path} run={run} onDeleted={onDeleted} />
            <SignalBand road={road} selection={selection} onSelect={setSelection} />
            {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(300px, 400px)' }, gap: 1.75, alignItems: 'start' }}>
                {scale && (
                    <BuilderRoad road={road} scale={scale} selection={selection} onSelect={setSelection} onAddDestination={addDestination}
                                 onMoveDestination={(milestone, date) => run(() => pathService.updateMilestone(path.id, milestone.id, { targetDate: date }, today), 'Could not move the destination')}
                                 onMoveStep={(projectId, checkpointId, date) => run(() => pathService.updateCheckpoint(projectId, checkpointId, { targetDate: date }, today), 'Could not move the step')} />
                )}
                <Paper variant="outlined" component="aside" aria-label="Selected" sx={{ borderRadius: 4, p: 2, position: { md: 'sticky' }, top: 12 }}>
                    {panel}
                </Paper>
            </Box>
        </Box>
    );
}
