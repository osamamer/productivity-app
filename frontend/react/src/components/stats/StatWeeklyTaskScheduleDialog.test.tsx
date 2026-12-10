import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StatWeeklyTaskScheduleDialog } from './StatWeeklyTaskScheduleDialog';
import { StatDefinition } from '../../types/Stats';

vi.mock('./StatConnectedTasks', () => ({
    StatConnectedTasks: () => null,
}));

const STAT: StatDefinition = {
    id: 'stat-1',
    name: 'Workout',
    type: 'BOOLEAN',
    morality: 'GOOD',
    archived: false,
    secret: false,
    displayOrder: 0,
    userId: 'user-1',
};

describe('StatWeeklyTaskScheduleDialog', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        // Thursday, Dec 10, 2026 at 14:00
        vi.setSystemTime(new Date(2026, 11, 10, 14, 0, 0));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows past planned days as selected and disabled while allowing future edits', async () => {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        const onConfirm = vi.fn();

        render(
            <StatWeeklyTaskScheduleDialog
                open
                definition={STAT}
                anchorPosition={{ top: 100, left: 100 }}
                initialDraft={{
                    taskName: 'Workout',
                    daysOfWeek: ['FRIDAY'],
                    pastDaysOfWeek: ['MONDAY', 'WEDNESDAY'],
                    timeOfDay: '18:00',
                    importance: 6,
                    weekStartDate: '2026-12-06',
                    weekCount: 1,
                }}
                onWeekChange={vi.fn()}
                onClose={vi.fn()}
                onConfirm={onConfirm}
                onConnectedTasksChanged={vi.fn()}
            />,
        );

        const monday = screen.getByRole('button', { name: 'MONDAY' });
        const tuesday = screen.getByRole('button', { name: 'TUESDAY' });
        const wednesday = screen.getByRole('button', { name: 'WEDNESDAY' });
        const friday = screen.getByRole('button', { name: 'FRIDAY' });
        const saturday = screen.getByRole('button', { name: 'SATURDAY' });

        expect(monday).toBeDisabled();
        expect(monday).toHaveAttribute('aria-pressed', 'true');
        expect(tuesday).toBeDisabled();
        expect(tuesday).toHaveAttribute('aria-pressed', 'false');
        expect(wednesday).toBeDisabled();
        expect(wednesday).toHaveAttribute('aria-pressed', 'true');
        expect(friday).toBeEnabled();
        expect(friday).toHaveAttribute('aria-pressed', 'true');

        await user.click(saturday);
        await user.click(screen.getByRole('button', { name: 'Schedule selected weeks' }));

        expect(onConfirm).toHaveBeenCalledWith(
            expect.objectContaining({
                daysOfWeek: ['FRIDAY', 'SATURDAY'],
                weekStartDate: '2026-12-06',
            }),
            false,
        );
    });

    it('shows what was planned for a past week in read-only mode', () => {
        render(
            <StatWeeklyTaskScheduleDialog
                open
                definition={STAT}
                anchorPosition={{ top: 100, left: 100 }}
                initialDraft={{
                    taskName: 'Workout',
                    daysOfWeek: [],
                    pastDaysOfWeek: ['TUESDAY', 'THURSDAY'],
                    timeOfDay: '18:00',
                    importance: 6,
                    weekStartDate: '2026-11-29',
                    weekCount: 1,
                }}
                onWeekChange={vi.fn()}
                onClose={vi.fn()}
                onConfirm={vi.fn()}
                onConnectedTasksChanged={vi.fn()}
            />,
        );

        expect(screen.getByRole('button', { name: 'TUESDAY' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'TUESDAY' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'THURSDAY' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'THURSDAY' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'FRIDAY' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'FRIDAY' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByText(/Past week — showing what was planned/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Schedule selected weeks' })).toBeDisabled();
    });

    it('carries past planned days into Keep repeating mode', async () => {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        const onConfirm = vi.fn();

        render(
            <StatWeeklyTaskScheduleDialog
                open
                definition={STAT}
                anchorPosition={{ top: 100, left: 100 }}
                initialDraft={{
                    taskName: 'Workout',
                    daysOfWeek: ['FRIDAY'],
                    pastDaysOfWeek: ['MONDAY'],
                    timeOfDay: '18:00',
                    importance: 6,
                    weekStartDate: '2026-12-06',
                    weekCount: 1,
                }}
                onWeekChange={vi.fn()}
                onClose={vi.fn()}
                onConfirm={onConfirm}
                onConnectedTasksChanged={vi.fn()}
            />,
        );

        await user.click(screen.getByRole('button', { name: 'Keep repeating' }));
        expect(screen.getByRole('button', { name: 'MONDAY' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'MONDAY' })).toHaveAttribute('aria-pressed', 'true');

        await user.click(screen.getByRole('button', { name: 'Save recurring schedule' }));
        expect(onConfirm).toHaveBeenCalledWith(
            expect.objectContaining({
                daysOfWeek: ['MONDAY', 'FRIDAY'],
            }),
            true,
        );
    });
});
