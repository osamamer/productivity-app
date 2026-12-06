import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardExit } from './CardExit';

describe('a Home card closing', () => {
    afterEach(() => {
        delete (Element.prototype as Partial<Element>).animate;
    });

    it('leaves an inert copy that folds away instead of vanishing at once', async () => {
        const animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null, oncancel: null }));
        Element.prototype.animate = animate as unknown as Element['animate'];
        const { rerender, container } = render(<CardExit><p>Your thing is still waiting</p></CardExit>);

        rerender(<CardExit>{null}</CardExit>);

        await waitFor(() => expect(animate).toHaveBeenCalled());
        const ghost = container.querySelector('[aria-hidden]');
        expect(ghost?.textContent).toBe('Your thing is still waiting');
        expect(container.firstElementChild?.childElementCount).toBe(0);
    });
});
