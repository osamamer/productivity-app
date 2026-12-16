import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage } from '../test/renderPage';

afterEach(() => vi.useRealTimers());

function renderSettings() {
    return renderPage(async () => {
        const { SettingsPage } = await import('./SettingsPage');
        return <SettingsPage />;
    }, { path: '/settings' });
}

describe('Settings', () => {
    it('renders its sections inline, including alarms and sections in their own files', async () => {
        await renderSettings();

        expect(await screen.findByText('Settings', { selector: 'h4' })).toBeInTheDocument();
        expect(await screen.findByRole('button', { name: 'Mental state check-ups', expanded: true })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Browser notifications', expanded: true })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Alarms', expanded: true })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Alarm settings' })).not.toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'Wake-up alarm' })).toBeInTheDocument();
    });

    it('lets sections be closed and reopened, and opens a closed section when jumped to from the side view', async () => {
        const user = userEvent.setup();
        await renderSettings();

        const alarmsHeader = await screen.findByRole('button', { name: 'Alarms', expanded: true });
        await user.click(alarmsHeader);
        expect(alarmsHeader).toHaveAttribute('aria-expanded', 'false');

        const navs = screen.getAllByRole('navigation', { name: 'Settings sections' });
        const jumpButton = within(navs[0]).getByRole('button', { name: 'Alarms' });
        await user.click(jumpButton);

        expect(alarmsHeader).toHaveAttribute('aria-expanded', 'true');
    });
});
