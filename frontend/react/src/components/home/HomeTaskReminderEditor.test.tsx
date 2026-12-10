import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeTask } from '../../test/fakeBackend';
import { HomeTaskReminderEditor } from './HomeTaskReminderEditor';

function renderEditor(taskSeriesId: string | null) {
    const onSave = vi.fn();
    const onSaveSeries = vi.fn();
    const task = makeTask({
        taskId: 'run', name: 'Run', taskSeriesId,
        scheduledPerformDateTime: '2030-01-01T10:00:00', reminderMinutesBefore: 15,
    });
    render(<HomeTaskReminderEditor task={task} onSave={onSave} onSaveSeries={onSaveSeries} />);
    return { onSave, onSaveSeries };
}

describe('Home reminder popup', () => {
    it('saves a one-off task as soon as the reminder changes', async () => {
        const { onSave } = renderEditor(null);

        await userEvent.click(screen.getByRole('button', { name: 'Delete reminder' }));

        expect(onSave).toHaveBeenCalledWith(null);
    });

    it('asks whether a repeating task changes once or every time', async () => {
        const { onSave, onSaveSeries } = renderEditor('series');

        await userEvent.click(screen.getByRole('combobox'));
        await userEvent.click(screen.getByRole('option', { name: '1 hour before' }));
        expect(onSave).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'All occurrences' }));

        expect(onSaveSeries).toHaveBeenCalledWith('series', 60);
        expect(onSave).not.toHaveBeenCalled();
    });
});
