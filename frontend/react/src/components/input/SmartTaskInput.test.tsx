import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { addDays, format } from 'date-fns';
import { describe, expect, it, vi } from 'vitest';
import { SmartTaskInput } from './SmartTaskInput';
import type { TaskToCreate } from '../../types/TaskToCreate';

function renderInput(onSubmit = vi.fn<(task: TaskToCreate) => void>()) {
    render(
        <LocalizationProvider dateAdapter={AdapterDateFns}>
            <SmartTaskInput onSubmit={onSubmit} />
        </LocalizationProvider>,
    );
    return onSubmit;
}

describe('SmartTaskInput !d', () => {
    it('opens the Date and time popup, applies what is chosen to the task and returns to the input', async () => {
        const user = userEvent.setup();
        const onSubmit = renderInput();
        const input = screen.getByPlaceholderText('Add a task...');

        await user.type(input, 'Pay rent !d');
        expect(await screen.findByRole('tab', { name: 'Date and time' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Tomorrow' }));
        await user.click(screen.getByRole('button', { name: 'Done' }));

        await vi.waitFor(() => expect(input).toHaveFocus());
        expect(input).toHaveValue('Pay rent');
        await user.type(input, '{Enter}');
        const tomorrow = format(addDays(new Date(), 1), 'yyyy-MM-dd');
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
            name: 'Pay rent',
            scheduledPerformDateTime: expect.stringMatching(new RegExp(`^${tomorrow}T\\d{2}:\\d{2}:00$`)),
        }));
    });

    it('confirms the popup with Enter, right away or after picking a day', async () => {
        const user = userEvent.setup();
        const onSubmit = renderInput();
        const input = screen.getByPlaceholderText('Add a task...');

        await user.type(input, 'Pay rent !d');
        await user.click(await screen.findByRole('button', { name: 'Tomorrow' }));
        await user.keyboard('{Enter}');

        await vi.waitFor(() => expect(input).toHaveFocus());
        expect(onSubmit).not.toHaveBeenCalled();
        await user.type(input, '!d');
        await screen.findByRole('tab', { name: 'Date and time' });
        await user.keyboard('{Enter}');
        await vi.waitFor(() => expect(input).toHaveFocus());
        await user.type(input, '{Enter}');

        const tomorrow = format(addDays(new Date(), 1), 'yyyy-MM-dd');
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
            name: 'Pay rent',
            scheduledPerformDateTime: expect.stringContaining(tomorrow),
        }));
    });

    it('creates the task without a date when the popup is cancelled', async () => {
        const user = userEvent.setup();
        const onSubmit = renderInput();
        const input = screen.getByPlaceholderText('Add a task...');

        await user.type(input, 'Call Sam !d');
        await user.click(await screen.findByRole('button', { name: 'Cancel' }));
        await user.type(input, '{Enter}');

        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Call Sam', scheduledPerformDateTime: '' }));
    });
});
