import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeTask } from '../../../test/fakeBackend';
import type { StatDefinition } from '../../../types/Stats';
import { WeekPlanner } from './WeekPlanner';
import { PLAN_DAY_START_HOUR } from './weekPlan';

const weekStart = new Date('2026-12-06T00:00:00');
const SLOT_HEIGHT = 22;

const stats = [
    { id: 'gym', name: 'Gym', type: 'BOOLEAN', displayOrder: 0 },
    { id: 'read', name: 'Reading', type: 'BOOLEAN', displayOrder: 1 },
    { id: 'sleep', name: 'Sleep', type: 'DURATION', displayOrder: 2 },
] as StatDefinition[];

function clickAt(day: string, hour: number) {
    fireEvent.click(screen.getByTestId(`plan-day-${day}`), { clientY: (hour - PLAN_DAY_START_HOUR) * 2 * SLOT_HEIGHT + 1 });
}

describe('WeekPlanner', () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date('2026-12-07T10:00:00'), shouldAdvanceTime: true, toFake: ['Date'] });
    });
    afterEach(() => vi.useRealTimers());

    function renderPlanner(onSave = vi.fn()) {
        render(
            <WeekPlanner
                weekStart={weekStart}
                items={[{ id: 'standup', title: 'Standup', start: '2026-12-08T09:00:00', end: '2026-12-08T09:30:00' }]}
                tasks={[makeTask({ name: 'Gym', linkedStatDefinitionId: 'gym', statScheduleWeekStart: '2026-12-06', scheduledPerformDateTime: '2026-12-09T18:00:00' })]}
                statDefinitions={stats}
                onClose={vi.fn()}
                onSave={onSave}
            />,
        );
        return onSave;
    }

    it('shows the week\'s events next to the stats that can be planned', () => {
        renderPlanner();

        expect(screen.getByText('Standup')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Gym/ })).toHaveTextContent('1×');
        expect(screen.getByRole('button', { name: /Reading/ })).toHaveTextContent('0×');
        expect(screen.queryByRole('button', { name: /Sleep/ })).not.toBeInTheDocument();
    });

    it('places the picked stat where you click and saves only what changed', async () => {
        const user = userEvent.setup();
        const onSave = renderPlanner();

        await user.click(screen.getByRole('button', { name: /Reading/ }));
        clickAt('2026-12-10', 21);
        clickAt('2026-12-11', 21);

        expect(screen.getByText('2 changes, saved as tasks for each stat')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Save plan' }));
        expect(onSave).toHaveBeenCalledWith('2026-12-06', { read: ['2026-12-10T21:00', '2026-12-11T21:00'] });
    });

    it('takes a planned stat away when it is clicked', async () => {
        const user = userEvent.setup();
        const onSave = renderPlanner();

        await user.click(screen.getByRole('button', { name: 'Remove Gym at Wed 6:00 PM' }));
        await user.click(screen.getByRole('button', { name: 'Save plan' }));

        expect(onSave).toHaveBeenCalledWith('2026-12-06', { gym: [] });
    });

    it('does not place stats in the past, and Discard puts everything back', async () => {
        const user = userEvent.setup();
        renderPlanner();

        clickAt('2026-12-06', 12);
        expect(screen.getByText('No changes yet')).toBeInTheDocument();

        clickAt('2026-12-12', 8);
        await user.click(screen.getByRole('button', { name: 'Discard' }));
        expect(screen.getByText('No changes yet')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save plan' })).toBeDisabled();
    });
});
