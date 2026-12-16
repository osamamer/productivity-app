import { describe, expect, it, vi } from 'vitest';
import type { DayTemplateApplication } from '../../types/DayTemplate';
import { applyTemplateToDates, templateAppliedMessage } from './templateApplication';

const application = (date: string): DayTemplateApplication => ({ templateId: 't', templateName: 'Workday', date, events: [], tasks: [] });

describe('applyTemplateToDates', () => {
    it('applies once per day, in date order, one after another', async () => {
        const order: string[] = [];
        const apply = vi.fn(async (_id: string, date: string) => { order.push(date); return application(date); });

        const result = await applyTemplateToDates(apply, 't', ['2026-12-09', '2026-12-07', '2026-12-09']);

        expect(order).toEqual(['2026-12-07', '2026-12-09']);
        expect(result.applied.map(item => item.date)).toEqual(['2026-12-07', '2026-12-09']);
        expect(result.failedDates).toEqual([]);
    });

    it('keeps going past a day that fails and reports it', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const apply = vi.fn(async (_id: string, date: string) => {
            if (date === '2026-12-08') throw new Error('nope');
            return application(date);
        });

        const result = await applyTemplateToDates(apply, 't', ['2026-12-07', '2026-12-08', '2026-12-09']);

        expect(result.applied.map(item => item.date)).toEqual(['2026-12-07', '2026-12-09']);
        expect(result.failedDates).toEqual(['2026-12-08']);
    });
});

describe('templateAppliedMessage', () => {
    it('names one day by its date and several by weekday', () => {
        expect(templateAppliedMessage('Workday', ['2026-12-08'])).toBe('Applied “Workday” to Dec 8');
        expect(templateAppliedMessage('Workday', ['2026-12-09', '2026-12-07', '2026-12-08']))
            .toBe('Applied “Workday” to Mon 7, Tue 8 and Wed 9');
    });
});
