import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoundaryCountdowns } from './BoundaryCountdowns';
import type { BoundaryCountdown, DesktopTimeouts, TimeoutState } from '../../services/desktop';

/** The desktop shell's bridge, the boundary this component talks to. */
function fakeShell(countdowns: BoundaryCountdown[]) {
    let listener: (() => void) | null = null;
    const state = { countdowns } as Pick<TimeoutState, 'countdowns'>;
    const timeouts = {
        getState: async () => ({ apps: [], urls: [], browser: {}, ...state }) as unknown as TimeoutState,
        onStatusChange: (callback: () => void) => {
            listener = callback;
            return () => { listener = null; };
        },
    } as unknown as DesktopTimeouts;
    return {
        timeouts,
        report: async (next: BoundaryCountdown[]) => {
            state.countdowns = next;
            await act(async () => listener?.());
        },
    };
}

function counter(name: string, minutesLeft: number, action: 'close' | 'minimize' = 'close'): BoundaryCountdown {
    return { key: name, name, deadline: Date.now() + minutesLeft * 60_000, totalSeconds: 1800, action };
}

describe('boundary countdowns in the corner of Home', () => {
    it('shows nothing while no boundaried app is counting down', async () => {
        const { timeouts } = fakeShell([]);
        render(<BoundaryCountdowns timeouts={timeouts} />);
        await act(async () => {});
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('stacks one counter per app, saying whether it closes or minimizes', async () => {
        const { timeouts } = fakeShell([counter('Chat', 4), counter('Music', 20, 'minimize')]);
        render(<BoundaryCountdowns timeouts={timeouts} />);

        expect(await screen.findByText('Chat closes in')).toBeInTheDocument();
        expect(screen.getByText('Music minimizes in')).toBeInTheDocument();
        expect(screen.getAllByRole('timer')).toHaveLength(2);
    });

    it('follows the shell as counters come and go', async () => {
        const shell = fakeShell([counter('Chat', 4)]);
        render(<BoundaryCountdowns timeouts={shell.timeouts} />);
        expect(await screen.findByText('Chat closes in')).toBeInTheDocument();

        await shell.report([counter('Firefox', 9)]);
        expect(screen.queryByText('Chat closes in')).not.toBeInTheDocument();
        expect(screen.getByText('Firefox closes in')).toBeInTheDocument();
    });

    it('keeps a minimized app, saying so, and a paused one with its time held still', async () => {
        const { timeouts } = fakeShell([
            { ...counter('Music', 20), status: 'minimized' },
            { key: 'chat', name: 'Chat', deadline: null, remainingMs: 7 * 60_000, totalSeconds: 1800, action: 'close', status: 'paused' },
        ]);
        render(<BoundaryCountdowns timeouts={timeouts} />);

        expect(await screen.findByText('Music · minimized, closes in')).toBeInTheDocument();
        expect(screen.getByText('Chat · paused while minimized')).toBeInTheDocument();
        expect(screen.getByRole('timer', { name: 'Chat · paused while minimized, 7:00 left' })).toBeInTheDocument();
    });
});
