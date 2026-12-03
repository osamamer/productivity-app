import { describe, expect, it } from 'vitest';
import type { StatDefinition } from '../../types/Stats';
import type { Path } from '../../types/Path';
import { emptyForm, extraSources, formFromPath, inputFieldErrors, newInput, statOptions, toSignalDraft, withSource, type PathForm } from './pathDraft';

function stat(overrides: Partial<StatDefinition> & Pick<StatDefinition, 'id' | 'name'>): StatDefinition {
    return { type: 'NUMBER', displayOrder: 0, userId: 'user', ...overrides };
}

const gym = stat({ id: 'gym', name: 'Gym', type: 'BOOLEAN', morality: 'GOOD' });
const writing = stat({ id: 'writing', name: 'Writing', type: 'BOOLEAN', additionalInputTypes: ['DURATION'] });
const words = stat({ id: 'words', name: 'Words', parentDefinitionId: 'writing' });
const takeaways = stat({ id: 'takeaways', name: 'Takeaways', morality: 'BAD' });
const diary = stat({ id: 'diary', name: 'Diary', secret: true });

describe('stat options', () => {
    it('labels sub stats under their parent and hides secret stats while locked', () => {
        expect(statOptions([gym, writing, words, diary], false).map(option => option.label))
            .toEqual(['Gym', 'Writing', 'Writing › Words']);
        expect(statOptions([diary], true).map(option => option.label)).toEqual(['Diary']);
    });
});

describe('new inputs', () => {
    it('count yes/no stats and take their direction from the stat', () => {
        expect(newInput(gym)).toMatchObject({ scoring: 'TIMES', target: '3', direction: 'MORE_IS_BETTER' });
        expect(newInput(takeaways)).toMatchObject({ scoring: 'TOTAL', target: '', direction: 'LESS_IS_BETTER' });
    });
});

describe('turning the form into a signal', () => {
    const form = (inputs: PathForm['inputs']): PathForm => ({ ...emptyForm(0), name: 'Writer', inputs });

    it('allows no inputs yet but needs a target for each input', () => {
        expect(toSignalDraft(form([]), [gym])).toEqual({ combineMethod: 'AVERAGE', inputs: [] });
        expect(toSignalDraft(form([newInput(takeaways)]), [takeaways])).toBe('Set a target for Takeaways.');
    });

    it('sends durations in minutes though they are typed in hours', () => {
        const input = { ...newInput(writing), valueSource: 'DURATION', target: '2.5' };
        const draft = toSignalDraft(form([input]), [writing]);
        expect(typeof draft === 'string' ? draft : draft.inputs[0].target).toBe(150);
    });

    it('allows a zero target only when less is better', () => {
        expect(toSignalDraft(form([{ ...newInput(gym), target: '0' }]), [gym])).toMatch(/above zero/);
        expect(typeof toSignalDraft(form([{ ...newInput(takeaways), target: '0' }]), [takeaways])).toBe('object');
    });

    it('round-trips a saved path, durations back in hours', () => {
        const path: Path = {
            id: 'p', name: 'Writer', color: '#A395F2', icon: 'writer', displayOrder: 0, paused: false,
            signal: { combineMethod: 'WEAKEST', inputs: [{
                id: 'i', statDefinitionId: 'writing', statName: 'Writing', unit: null, valueSource: 'DURATION', valueType: 'DURATION',
                direction: 'MORE_IS_BETTER', period: 'WEEK', scoring: 'TOTAL', target: 150, weight: 1,
            }] },
        };
        const restored = formFromPath(path);
        expect(restored.inputs[0].target).toBe('2.5');
        expect(toSignalDraft(restored, [writing])).toEqual({ combineMethod: 'WEAKEST', inputs: [{
            statDefinitionId: 'writing', valueSource: 'DURATION', direction: 'MORE_IS_BETTER', scoring: 'TOTAL', target: 150, weight: 1,
        }] });
    });
});

describe('focus time', () => {
    const linked = { ...writing, focusTaskNames: ['Write'] };

    it('is offered for stats with linked tasks, and stays listed when already chosen', () => {
        expect(extraSources(linked, 'VALUE')).toEqual(['DURATION', 'FOCUS_TIME']);
        expect(extraSources({ ...gym, recurringTaskSeriesId: 'series' }, 'VALUE')).toEqual(['FOCUS_TIME']);
        expect(extraSources(gym, 'VALUE')).toEqual([]);
        expect(extraSources(gym, 'FOCUS_TIME')).toEqual(['FOCUS_TIME']);
    });

    it('starts as a weekly total typed in hours and sent in minutes', () => {
        const input = withSource(newInput(linked), linked, 'FOCUS_TIME');
        expect(input).toMatchObject({ scoring: 'TOTAL', target: '' });
        const draft = toSignalDraft({ ...emptyForm(0), inputs: [{ ...input, target: '5' }] }, [linked]);
        expect(draft).toMatchObject({ inputs: [{ valueSource: 'FOCUS_TIME', target: 300 }] });
    });

    it('gives the stat’s own defaults back when left', () => {
        const focus = { ...withSource(newInput(linked), linked, 'FOCUS_TIME'), target: '5' };
        expect(withSource(focus, linked, 'VALUE')).toEqual(newInput(linked));
    });
});

describe('signal input field errors', () => {
    it('name each field that needs fixing', () => {
        expect(inputFieldErrors({ ...newInput(gym), target: '', weight: '' }, [gym])).toEqual({ target: 'Required', weight: 'Required' });
        expect(inputFieldErrors({ ...newInput(gym), statDefinitionId: 'gone' }, [gym])).toEqual({ stat: 'Choose a stat' });
        expect(inputFieldErrors({ ...newInput(gym), target: '0' }, [gym])).toEqual({ target: 'Must be above zero' });
        expect(inputFieldErrors(newInput(gym), [gym])).toEqual({});
    });
});
