import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopTimeouts, TimeoutState } from '../services/desktop';

const STATE: TimeoutState = {
    apps: [
        { id: 'firefox.desktop', name: 'Firefox', icon: null, aliases: [], settings: null },
        {
            id: 'steam.desktop', name: 'Steam', icon: null, aliases: [], usedTodaySeconds: 600, opensToday: 1,
            settings: { delaySeconds: 10, closeAfterSeconds: 0, dailyLimitSeconds: 3600, autoOpen: false, message: '' },
        },
    ],
    urls: [{ url: 'youtube.com', delaySeconds: 15, closeAfterSeconds: 600, dailyLimitSeconds: 1800, message: 'Breathe' }],
    browser: { hostInstalled: true, extensionDir: '/ext', sessionDeadline: null, unlockedUrls: [] },
};

function timeouts(): DesktopTimeouts {
    return {
        getState: async () => STATE,
        lockReason: async () => null,
        saveApp: vi.fn(), removeApp: vi.fn(), saveUrl: vi.fn(), removeUrl: vi.fn(),
        installBrowserHost: vi.fn(), openExtensionFolder: vi.fn(), setAppearance: vi.fn(),
    };
}

/** The Boundaries tab as the desktop app shows it, against a shell that keeps its state in memory. */
async function renderBoundaries() {
    vi.resetModules();
    window.claritardDesktop = { timeouts: timeouts() } as unknown as typeof window.claritardDesktop;
    Element.prototype.scrollIntoView = vi.fn();
    const { BoundariesPage } = await import('./BoundariesPage');
    render(<MemoryRouter><BoundariesPage /></MemoryRouter>);
    return within(await screen.findByRole('list', { name: 'Boundary status' }));
}

afterEach(() => {
    delete (window as { claritardDesktop?: unknown }).claritardDesktop;
});

describe('Boundaries Today list', () => {
    it('opens an app’s pause settings when its row is clicked', async () => {
        const user = userEvent.setup();
        const today = await renderBoundaries();
        expect(screen.getByText('Choose an app to give it a pause.')).toBeInTheDocument();

        await user.click(today.getByRole('button', { name: 'Steam: open its settings' }));

        expect(screen.queryByText('Choose an app to give it a pause.')).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Steam' })).toBeInTheDocument();
        expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });

    it('opens a site timer for editing when its row is clicked', async () => {
        const user = userEvent.setup();
        const today = await renderBoundaries();

        await user.click(today.getByRole('button', { name: 'youtube.com: open its settings' }));

        expect(screen.getByDisplayValue('Breathe')).toBeInTheDocument();
    });
});
