import { useState } from 'react';
import { Button, Dialog, MenuItem, Popover, Select, TextField } from '@mui/material';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CONFIRMS_POPUP } from './enterConfirm';

describe('Enter in a popup', () => {
    it('presses the filled button, also from a multi-line field, where Shift+Enter starts a new line', async () => {
        const save = vi.fn();
        render(<Dialog open><TextField multiline label="Note" /><Button>Cancel</Button><Button variant="contained" onClick={save}>Save</Button></Dialog>);

        await userEvent.type(screen.getByLabelText('Note'), 'one{Shift>}{Enter}{/Shift}two');
        expect(save).not.toHaveBeenCalled();
        await userEvent.keyboard('{Enter}');

        expect(save).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Note')).toHaveValue('one\ntwo');
    });

    it('submits a form once', async () => {
        const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
        render(<Dialog open><form onSubmit={submit}><TextField label="Name" /><Button type="submit">Create</Button></form></Dialog>);
        await userEvent.type(screen.getByLabelText('Name'), 'Health{Enter}');
        expect(submit).toHaveBeenCalledTimes(1);
    });

    it('confirms a delete with its only red button', async () => {
        const remove = vi.fn();
        render(<Dialog open><Button>Cancel</Button><Button color="error" onClick={remove}>Delete</Button></Dialog>);
        await userEvent.keyboard('{Enter}');
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('prefers the marked button over a more destructive filled one', async () => {
        const one = vi.fn();
        const all = vi.fn();
        render(<Dialog open><Button {...CONFIRMS_POPUP} onClick={one}>This one</Button><Button variant="contained" color="error" onClick={all}>All</Button></Dialog>);
        await userEvent.keyboard('{Enter}');
        expect(one).toHaveBeenCalledTimes(1);
        expect(all).not.toHaveBeenCalled();
    });

    it('confirms after a choice was clicked, but presses a button reached with Tab', async () => {
        const save = vi.fn();
        const tomorrow = vi.fn();
        render(<Dialog open><Button onClick={tomorrow}>Tomorrow</Button><Button variant="contained" onClick={save}>Done</Button></Dialog>);

        await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
        await userEvent.keyboard('{Enter}');
        expect([tomorrow.mock.calls.length, save.mock.calls.length]).toEqual([1, 1]);

        screen.getByRole('button', { name: 'Done' }).focus();
        await userEvent.tab();
        screen.getByRole('button', { name: 'Tomorrow' }).focus();
        await userEvent.keyboard('{Enter}');
        expect([tomorrow.mock.calls.length, save.mock.calls.length]).toEqual([2, 1]);
    });

    it('confirms after picking from a select instead of opening it again', async () => {
        const save = vi.fn();
        render(<Dialog open><Select defaultValue="a"><MenuItem value="a">A</MenuItem><MenuItem value="b">B</MenuItem></Select><Button variant="contained" onClick={save}>Save</Button></Dialog>);
        await userEvent.click(screen.getByRole('combobox'));
        await userEvent.click(await screen.findByRole('option', { name: 'B' }));
        await vi.waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
        await userEvent.keyboard('{Enter}');
        expect(save).toHaveBeenCalledTimes(1);
    });

    it('closes a popup that has nothing to confirm', async () => {
        function Filters() {
            const [open, setOpen] = useState(true);
            return <Popover open={open} onClose={() => setOpen(false)} anchorReference="none" transitionDuration={0}><TextField label="Filter" /></Popover>;
        }
        render(<Filters />);
        await userEvent.type(screen.getByLabelText('Filter'), 'x{Enter}');
        await vi.waitFor(() => expect(screen.queryByLabelText('Filter')).toBeNull());
    });
});
