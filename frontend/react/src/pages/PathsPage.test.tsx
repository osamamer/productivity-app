import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage } from '../test/renderPage';
import { API } from '../test/server';
import { edgePath, roadGeometry, roadPhase, TODAY_Y, WEEK_PX, weekRow } from '../components/paths/roadLayout';
import { WALL_GREY } from '../components/paths/roadStyle';
import type {
    Checkpoint, CheckpointDraft, Milestone, MilestoneDraft, Path, PathDraft, PathRoad, PathsOverview, WeekStrength,
} from '../types/Path';
import type { StatDefinition } from '../types/Stats';

afterEach(() => vi.useRealTimers());

const NOW = '2026-11-26T10:00:00Z';
const gym: StatDefinition = { id: 'gym', name: 'Gym', type: 'BOOLEAN', morality: 'GOOD', displayOrder: 0, userId: 'user' };
const words: StatDefinition = { id: 'words', name: 'Words', type: 'NUMBER', unit: 'words', displayOrder: 1, userId: 'user' };

function checkpoint(overrides: Partial<Checkpoint> = {}): Checkpoint {
    return {
        id: 'act-two', projectId: 'project-rewrite', name: 'Act II done', targetDate: '2027-02-25', displayOrder: 0,
        metric: { statDefinitionId: 'words', statName: 'Words', unit: 'words', valueSource: 'VALUE', valueType: 'NUMBER',
            aggregation: 'SUM', countFrom: '2026-11-01', baseline: 70_100, targetValue: 99_000, falling: false },
        current: 72_100, progress: 0.73, reachedOn: null, projectedOn: null, taskCount: 0, completedTaskCount: 0, ...overrides,
    };
}

function milestone(overrides: Partial<Milestone> = {}): Milestone {
    return {
        id: 'rewrite', projectId: 'project-rewrite', name: 'Finish the rewrite', targetDate: '2027-07-22', displayOrder: 0,
        done: false, doneOn: null, progress: 0.49, projectedOn: null, taskCount: 0, completedTaskCount: 0, checkpoints: [], ...overrides,
    };
}

function weeks(achieved: number[], target: number): WeekStrength[] {
    // Oldest first, ending with the current week (which began on Sunday 2026-11-22).
    return achieved.map((count, index) => {
        const start = new Date(Date.UTC(2026, 10, 22 - 7 * (achieved.length - 1 - index)));
        return { weekStart: start.toISOString().slice(0, 10), elapsedDays: 7, strength: count / target, inputs: [{ score: count / target, achieved: count }] };
    });
}

function gymPath(overrides: Partial<Path> = {}): Path {
    return {
        id: 'body', name: 'Body', color: '#F08E84', icon: 'body', displayOrder: 0, paused: false,
        signal: { combineMethod: 'AVERAGE', inputs: [{
            id: 'input', statDefinitionId: 'gym', statName: 'Gym', unit: null, valueSource: 'VALUE', valueType: 'BOOLEAN',
            direction: 'MORE_IS_BETTER', period: 'WEEK', scoring: 'TIMES', target: 4, weight: 1,
        }] },
        ...overrides,
    };
}

/** An in-memory paths API for the overview, path creation and signal previews. */
function pathsApi(initial: PathRoad[], definitions: StatDefinition[]) {
    const state = {
        roads: [...initial],
        created: [] as PathDraft[],
        milestonesCreated: [] as MilestoneDraft[],
        milestoneUpdates: [] as MilestoneDraft[],
        checkpointsCreated: [] as CheckpointDraft[],
        pathUpdates: [] as PathDraft[],
    };
    const findRoad = (pathId: unknown) => state.roads.find(road => road.path.id === pathId);
    const handlers = [
        http.get(`${API}/api/v1/paths/overview`, () => HttpResponse.json<PathsOverview>({
            today: '2026-11-26', view: { sort: 'ATTENTION', shape: 'STRAIGHT', edges: 'CONSTANT' }, paths: state.roads,
        })),
        http.post(`${API}/api/v1/paths/signal-preview`, () => HttpResponse.json({ signal: gymPath().signal, weeks: weeks([2, 4], 4) })),
        http.post(`${API}/api/v1/paths`, async ({ request }) => {
            const draft = await request.json() as PathDraft;
            state.created.push(draft);
            const path = gymPath({ id: 'new', name: draft.name ?? '', color: draft.color ?? '#A395F2', signal: { combineMethod: 'AVERAGE', inputs: [] } });
            state.roads.push({ path, weeks: weeks([0, 0, 3, 2], 4), milestones: [] });
            return HttpResponse.json(path, { status: 201 });
        }),
        http.get(`${API}/api/v1/stats/definitions`, () => HttpResponse.json(definitions)),
        http.patch(`${API}/api/v1/paths/:pathId`, async ({ params, request }) => {
            const draft = await request.json() as PathDraft;
            state.pathUpdates.push(draft);
            const road = findRoad(params.pathId);
            if (!road) return new HttpResponse(null, { status: 404 });
            if (draft.signal) {
                road.path = { ...road.path, signal: { combineMethod: draft.signal.combineMethod, inputs: draft.signal.inputs.map((input, index) => ({
                    ...gymPath().signal.inputs[0], ...input, id: `input-${index}`, statName: input.statDefinitionId === 'gym' ? 'Gym' : 'Words',
                })) } };
            }
            return HttpResponse.json(road.path);
        }),
        http.patch(`${API}/api/v1/paths/:pathId/milestones/:milestoneId`, async ({ params, request }) => {
            const draft = await request.json() as MilestoneDraft;
            state.milestoneUpdates.push(draft);
            const road = findRoad(params.pathId);
            const found = road?.milestones.find(item => item.id === params.milestoneId);
            if (!road || !found) return new HttpResponse(null, { status: 404 });
            const updated = { ...found, ...draft, doneOn: draft.done ? '2026-11-26' : found.doneOn };
            road.milestones = road.milestones.map(item => (item.id === found.id ? updated as Milestone : item));
            return HttpResponse.json(updated);
        }),
        http.post(`${API}/api/v1/paths/:pathId/milestones`, async ({ params, request }) => {
            const draft = await request.json() as MilestoneDraft;
            state.milestonesCreated.push(draft);
            const created = milestone({ id: 'created', projectId: 'project-created', name: draft.name ?? '', targetDate: draft.targetDate ?? null, progress: 0 });
            findRoad(params.pathId)?.milestones.push(created);
            return HttpResponse.json(created, { status: 201 });
        }),
        http.post(`${API}/api/v1/projects/:projectId/checkpoints`, async ({ params, request }) => {
            const draft = await request.json() as CheckpointDraft;
            state.checkpointsCreated.push(draft);
            const created = checkpoint({ id: 'created-checkpoint', projectId: String(params.projectId), name: draft.name ?? '' });
            state.roads.flatMap(road => road.milestones).find(item => item.projectId === params.projectId)?.checkpoints.push(created);
            return HttpResponse.json(created, { status: 201 });
        }),
    ];
    return { state, handlers };
}

async function renderPaths(roads: PathRoad[], path = '/paths', definitions = [gym, words]) {
    const api = pathsApi(roads, definitions);
    await renderPage(async () => {
        const [{ PathsPage }, { Route, Routes }] = await Promise.all([import('./PathsPage'), import('react-router-dom')]);
        return <Routes><Route path="/paths/*" element={<PathsPage />} /></Routes>;
    }, { now: NOW, path, handlers: api.handlers });
    return api.state;
}

// Each road is a large SVG (a year of weeks), so a cold first render can pass 5 s on a busy machine.
describe('Paths', { timeout: 15_000 }, () => {
    it('draws a road per path and says how many are on pace this week', async () => {
        await renderPaths([
            { path: gymPath(), weeks: weeks([4, 3, 4, 4], 4), milestones: [] },
            { path: gymPath({ id: 'writer', name: 'Writer', icon: 'writer', displayOrder: 1 }), weeks: weeks([4, 2, 1, 2], 4), milestones: [] },
        ]);

        expect(await screen.findByRole('img', { name: 'Body path' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Writer path' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1, name: 'This week, 1 of 2 paths are on pace.' })).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Paths' })).not.toBeInTheDocument();
        expect(screen.getAllByText('Gym · 4×/wk')).toHaveLength(2);
    });

    it('uses the manual order, curved roads and weekly edge colours with older view preferences', async () => {
        await renderPaths([
            { path: gymPath(), weeks: weeks([4, 4, 4, 4], 4), milestones: [] },
            { path: gymPath({ id: 'writer', name: 'Writer', displayOrder: 1 }), weeks: weeks([1, 0, 1, 0], 4), milestones: [] },
        ]);

        await screen.findByRole('img', { name: 'Body path' });
        const roads = screen.getAllByRole('img', { name: / path$/ });
        expect(roads.map(road => road.getAttribute('aria-label'))).toEqual(['Body path', 'Writer path']);
        const writerRoad = screen.getByRole('img', { name: 'Writer path' });
        const { top, bottom } = weekRow(3);
        const curvedDash = edgePath(roadGeometry(roadPhase('writer'), true), 0, top + 4, bottom - 4);
        expect(writerRoad.querySelector('.path-week-dash')).toHaveAttribute('d', curvedDash);
        expect(writerRoad.querySelector(`linearGradient[id^="wall-"] stop[stop-color="${WALL_GREY}"]`)).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: /Sort paths|Road edges|Road shape/ })).not.toBeInTheDocument();
    });

    it('names a week when its centre dash is hovered', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }]);

        const road = await screen.findByRole('img', { name: 'Body path' });
        const lastWeek = road.querySelector('[data-tip^="Week of Nov 15"] path') as Element;
        fireEvent.pointerMove(lastWeek, { clientX: 10, clientY: 10 });

        expect(await screen.findByRole('tooltip')).toHaveTextContent('Week of Nov 15 · 3 of 4');
    });

    it.each(['/paths', '/paths/body'])('shows this week’s progress on the today dot at %s', async path => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }], path);

        const road = await screen.findByRole('img', { name: /Body (path|road)/ });
        fireEvent.pointerMove(road.querySelector('.path-today-dot') as Element, { clientX: 10, clientY: 10 });

        expect(await screen.findByRole('tooltip')).toHaveTextContent('Today · Week of Nov 22 · 2 of 4');
    });

    it('creates a path from just a name and colour, confirming with Enter, and opens its builder', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([]);

        await user.click(await screen.findByRole('button', { name: 'New path' }));
        const dialog = await screen.findByRole('dialog', { name: 'New path' });
        expect(within(dialog).getAllByRole('textbox')).toHaveLength(1);
        expect(within(dialog).queryByRole('button', { name: /stat/i })).not.toBeInTheDocument();
        await user.click(within(dialog).getByRole('button', { name: 'Colour #F08E84' }));
        await user.type(within(dialog).getByLabelText(/^Name/), 'Body{Enter}');

        await waitFor(() => expect(api.created).toEqual([{ name: 'Body', color: '#F08E84' }]));
        expect(await screen.findByRole('textbox', { name: 'Path name' })).toHaveValue('Body');
        expect(screen.getByText('What shows you’re on this path?')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Body road' })).toBeInTheDocument();
    });

    it('adds a signal input in a popup on its new stream, and edits it there again', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([{ path: gymPath({ signal: { combineMethod: 'AVERAGE', inputs: [] } }), weeks: weeks([0, 0], 4), milestones: [] }], '/paths/body');

        const signal = await screen.findByRole('region', { name: 'Signal' });
        await user.click(within(signal).getByRole('button', { name: 'Add a signal input' }));
        // The new input waits as a dashed stream; its editor opens on it (and hides the page behind it from assistive tech).
        expect(within(signal).getByRole('button', { name: 'Set up the new signal input', hidden: true })).toHaveAttribute('aria-pressed', 'true');
        const target = await screen.findByLabelText(/^Target \(times a week\)/);
        await user.clear(target);
        await user.type(target, '4{Enter}');

        await waitFor(() => expect(api.pathUpdates).toHaveLength(1));
        expect(api.pathUpdates[0].signal?.inputs).toEqual([expect.objectContaining({ statDefinitionId: 'gym', scoring: 'TIMES', target: 4 })]);
        await waitFor(() => expect(screen.queryByLabelText(/^Target \(times a week\)/)).not.toBeInTheDocument());
        const source = await within(signal).findByRole('button', { name: 'Edit Gym' });
        expect(source).toHaveTextContent('4×/wk');
        expect(within(signal).queryByRole('button', { name: 'Set up the new signal input' })).not.toBeInTheDocument();

        // Clicking a stream's source opens its editor without resizing the source.
        await user.click(source);
        expect(await screen.findByLabelText(/^Target \(times a week\)/)).toHaveValue('4');
        expect(source).toHaveAttribute('aria-pressed', 'true');
        expect(source.querySelector('.signal-node')).toHaveAttribute('r', '13');
    });

    it('measures a stat with linked tasks by its focus time', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }], '/paths/body',
            [{ ...gym, focusTaskNames: ['Train'] }, words]);

        await user.click(await screen.findByRole('button', { name: 'Edit Gym' }));
        await user.click(await screen.findByRole('combobox', { name: 'Measure' }));
        await user.click(await screen.findByRole('option', { name: 'Focus time' }));
        await user.type(screen.getByLabelText(/^Target \(hours a week\)/), '5{Enter}');

        await waitFor(() => expect(api.pathUpdates).toHaveLength(1));
        expect(api.pathUpdates[0].signal?.inputs).toEqual([expect.objectContaining({ statDefinitionId: 'gym', valueSource: 'FOCUS_TIME', scoring: 'TOTAL', target: 300 })]);
        expect(await screen.findByRole('button', { name: 'Edit Gym focus' })).toBeInTheDocument();
    });

    it('draws the signal and the road in one box, the streams above the road’s far end', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }], '/paths/body');

        const box = await screen.findByTestId('builder-road');
        const signal = within(box).getByRole('region', { name: 'Signal' });
        const road = within(box).getByRole('img', { name: 'Body road' });
        expect(signal.compareDocumentPosition(road) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('keeps a new input’s stream when its popup is closed without saving', async () => {
        const user = userEvent.setup();
        await renderPaths([{ path: gymPath({ signal: { combineMethod: 'AVERAGE', inputs: [] } }), weeks: weeks([0, 0], 4), milestones: [] }], '/paths/body');

        const signal = await screen.findByRole('region', { name: 'Signal' });
        await user.click(within(signal).getByRole('button', { name: 'Add a signal input' }));
        await screen.findByLabelText(/^Target \(times a week\)/);
        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        const placeholder = within(signal).getByRole('button', { name: 'Set up the new signal input' });
        expect(placeholder).toHaveTextContent('click to set up');
        await user.click(placeholder);
        expect(await screen.findByLabelText(/^Target \(times a week\)/)).toBeInTheDocument();
    });

    it('draws milestones as rings ahead, done ones behind and undated ones in Someday', async () => {
        await renderPaths([{
            path: gymPath(), weeks: weeks([3, 2], 4), milestones: [
                milestone({ checkpoints: [checkpoint()] }),
                milestone({ id: 'edit', projectId: 'project-edit', name: 'Edit it', targetDate: null, displayOrder: 1 }),
                milestone({ id: 'tenk', projectId: 'project-tenk', name: 'First 10k', done: true, doneOn: '2026-11-15', displayOrder: 2 }),
            ],
        }]);

        await screen.findByRole('img', { name: 'Body path' });
        expect(screen.getByRole('button', { name: 'Milestone Finish the rewrite' })).toHaveTextContent('49% · Jul 22');
        expect(screen.getByRole('button', { name: 'Milestone Edit it' })).toHaveTextContent('not planned yet');
        expect(screen.getByRole('button', { name: 'Milestone First 10k' })).toHaveTextContent('✓ First 10kDone · Nov 15');
    });

    it('shows a checkpoint’s progress when its tick is hovered', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [milestone({ checkpoints: [checkpoint()] })] }]);

        const road = await screen.findByRole('img', { name: 'Body path' });
        fireEvent.pointerMove(road.querySelector('.path-checkpoint line') as Element, { clientX: 10, clientY: 10 });

        expect(await screen.findByRole('tooltip')).toHaveTextContent('Act II done · Feb 25 · 72k of 99k words');
    });

    it('adds a destination where the road is clicked, then a step measured by a stat', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }], '/paths/body');

        const road = await screen.findByRole('img', { name: 'Body road' });
        // Four weeks above the today line, which closes the current week on Sunday Nov 29.
        fireEvent.click(road.querySelector('[data-road-hit]') as Element, { clientY: TODAY_Y - 4 * WEEK_PX });

        await waitFor(() => expect(api.milestonesCreated).toEqual([{ name: 'New destination', targetDate: '2026-12-27' }]));
        const panel = await screen.findByRole('complementary', { name: 'Selected' });
        expect(await within(panel).findByLabelText(/^Name/)).toHaveValue('New destination');

        await user.click(within(panel).getByRole('button', { name: 'Add a step' }));
        await user.type(within(panel).getByLabelText(/^Step/), '14 km long run');
        // Enter in a step field saves the step.
        await user.type(within(panel).getByLabelText(/Reached at/), '14{Enter}');

        await waitFor(() => expect(api.checkpointsCreated).toHaveLength(1));
        expect(api.checkpointsCreated[0]).toMatchObject({ name: '14 km long run', statDefinitionId: 'gym', aggregation: 'COUNT_DAYS', targetValue: 14 });
        expect(await within(panel).findByRole('button', { name: 'Open step 14 km long run' })).toBeInTheDocument();
    });

    it('marks a destination reached with its check circle', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [milestone()] }], '/paths/body?destination=rewrite');

        await user.click(await screen.findByRole('button', { name: 'Mark reached' }));

        await waitFor(() => expect(api.milestoneUpdates).toEqual([{ done: true }]));
        expect(await screen.findByRole('button', { name: 'Mark not reached' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('opens a path’s builder from its column and a destination from its ring', async () => {
        const user = userEvent.setup();
        await renderPaths([{
            path: gymPath(), weeks: weeks([4, 3, 2], 4), milestones: [milestone({ projectedOn: '2027-10-22', checkpoints: [checkpoint()] })],
        }]);

        await user.click(await screen.findByRole('button', { name: 'Milestone Finish the rewrite' }));

        const panel = await screen.findByRole('complementary', { name: 'Selected' });
        expect(await within(panel).findByLabelText(/^Name/)).toHaveValue('Finish the rewrite');
        expect(within(panel).getByText('Heading here now')).toBeInTheDocument();
        expect(within(panel).getByText('At recent pace: Oct 22, 13 weeks after the target')).toBeInTheDocument();
        expect(within(panel).getByRole('button', { name: 'Open step Act II done' })).toHaveTextContent('72k of 99k words');
        expect(screen.getByRole('button', { name: 'Edit Gym' })).toHaveTextContent('4×/wk');
    });

    it('marks where recent pace would reach a milestone later than planned', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [milestone({ projectedOn: '2027-10-22' })] }]);

        const road = await screen.findByRole('img', { name: 'Body path' });
        expect(road.querySelector('[data-tip="Finish the rewrite at recent pace · Oct 22"]')).not.toBeNull();
    });

    it('sends an unknown path back to the overview', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [] }], '/paths/missing');

        expect(await screen.findByRole('img', { name: 'Body path' })).toBeInTheDocument();
    });

    it('turns a required field red when it is left empty or the form is submitted', async () => {
        const user = userEvent.setup();
        const api = await renderPaths([]);

        await user.click(await screen.findByRole('button', { name: 'New path' }));
        const dialog = await screen.findByRole('dialog', { name: 'New path' });
        const name = within(dialog).getByRole('textbox', { name: /Name/ });
        expect(name).not.toHaveAttribute('aria-invalid', 'true');

        await user.click(within(dialog).getByRole('button', { name: 'Create path' }));

        expect(name).toHaveAttribute('aria-invalid', 'true');
        expect(within(dialog).getByText('Give the path a name')).toBeInTheDocument();
        expect(api.created).toEqual([]);
    });

    it('labels weeks and steps on a path’s own road when hovered', async () => {
        await renderPaths([{ path: gymPath(), weeks: weeks([3, 2], 4), milestones: [milestone({ checkpoints: [checkpoint()] })] }], '/paths/body');

        const road = await screen.findByRole('img', { name: 'Body road' });
        fireEvent.pointerMove(road.querySelector('[data-tip^="Week of Nov 15"] path') as Element, { clientX: 10, clientY: 10 });
        const tooltip = await screen.findByRole('tooltip');
        expect(tooltip).toHaveTextContent('Week of Nov 15 · 3 of 4');
        // Outside the page, whose entrance animation would otherwise offset the fixed position.
        expect(tooltip.parentElement).toBe(document.body);

        fireEvent.pointerMove(within(road).getByRole('button', { name: 'Step Act II done' }), { clientX: 10, clientY: 20 });
        expect(screen.getByRole('tooltip')).toHaveTextContent('Act II done · Feb 25 · 72k of 99k words');
    });
});
