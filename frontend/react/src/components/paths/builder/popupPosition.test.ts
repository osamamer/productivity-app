import { describe, expect, it } from 'vitest';
import { positionUnder } from './popupPosition';

describe('popup position', () => {
    it('is just under the middle of the clicked element', () => {
        const element = { getBoundingClientRect: () => ({ left: 100, width: 40, bottom: 200 }) } as unknown as Element;
        expect(positionUnder(element)).toEqual({ top: 208, left: 120 });
    });
});
