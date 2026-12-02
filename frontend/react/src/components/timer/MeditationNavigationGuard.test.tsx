import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { API, server } from '../../test/server';
import type { MeditationSession } from '../../types/MeditationSession';
import { MeditationNavigationGuard } from './MeditationNavigationGuard';

function session(running: boolean): MeditationSession {
    return {
        id: 'sit', running, active: true, totalSessionTime: 60, startTime: '2026-11-26T10:00:00', expiresAt: null,
        lastUnpauseTime: null, lastPauseTime: null, endTime: null, moodBefore: 5, moodAfter: 0, numIntervalBells: 0, intendedLength: 600,
    } as MeditationSession;
}

function renderGuard(current: MeditationSession) {
    server.use(http.get(`${API}/api/v1/meditation/active`, () => HttpResponse.json(current)));
    const router = createMemoryRouter([
        { path: '/meditation', element: <><Link to="/home">Home</Link><MeditationNavigationGuard session={current} onSessionEnded={vi.fn()} onError={vi.fn()} /></> },
        { path: '/home', element: <p>Home page</p> },
    ], { initialEntries: ['/meditation'] });
    render(<RouterProvider router={router} />);
}

describe('leaving the meditation page', () => {
    it('asks first while the meditation runs', async () => {
        renderGuard(session(true));
        await userEvent.click(screen.getByRole('link', { name: 'Home' }));

        expect(await screen.findByText('End meditation and leave?')).toBeInTheDocument();
        expect(screen.queryByText('Home page')).not.toBeInTheDocument();
    });

    it('just leaves while it is paused', async () => {
        renderGuard(session(false));
        await userEvent.click(screen.getByRole('link', { name: 'Home' }));

        expect(await screen.findByText('Home page')).toBeInTheDocument();
    });

    it('does not end a paused meditation when the window closes', () => {
        renderGuard(session(false));
        expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
    });
});
