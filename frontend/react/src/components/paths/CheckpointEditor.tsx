import { Alert, Box, Button, MenuItem, TextField } from '@mui/material';
import { useState, type KeyboardEvent } from 'react';
import { AppDateField } from '../input/AppPickerFields';
import type { StatDefinition } from '../../types/Stats';
import type { CheckpointAggregation, CheckpointDraft } from '../../types/Path';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { AGGREGATION_OPTIONS, checkpointFieldErrors, toCheckpointDraft, type CheckpointField, type CheckpointForm } from './checkpointDraft';
import { valueTypeOf, type StatOption } from './pathDraft';

// A date with its calendar button needs this much room; below it the field moves to its own line.
const DATE_FIELD = { flex: '1 1 190px', minWidth: 190 };

interface Props {
    initial: CheckpointForm;
    options: StatOption[];
    definitions: StatDefinition[];
    submitLabel: string;
    onSubmit: (draft: CheckpointDraft) => Promise<void>;
    onCancel: () => void;
}

const SOURCE_LABELS: Record<string, string> = { DURATION: 'Duration', NUMBER: 'Number', TIME: 'Time', RANGE: 'Range', BOOLEAN: 'Yes/no' };

/** A step's (checkpoint's) name, date and the stat metric that reaches it. */
export function CheckpointEditor({ initial, options, definitions, submitLabel, onSubmit, onCancel }: Props) {
    const [form, setForm] = useState(initial);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const definition = definitions.find(item => item.id === form.statDefinitionId);
    const unit = valueTypeOf(definition, form.valueSource) === 'DURATION' ? 'hours' : definition?.unit;
    const update = (change: Partial<CheckpointForm>) => setForm(current => ({ ...current, ...change }));

    const fields = useFieldErrors<CheckpointField>(checkpointFieldErrors(form, definitions));

    const submit = async () => {
        if (!fields.touchAll()) return;
        const draft = toCheckpointDraft(form, definitions);
        if (typeof draft === 'string') return setError(draft);
        setSaving(true);
        setError(null);
        try {
            await onSubmit(draft);
        } catch (saveError) {
            console.error('Could not save the checkpoint:', saveError);
            setError(saveError instanceof Error ? saveError.message : 'Could not save the checkpoint.');
            setSaving(false);
        }
    };

    // Enter in a field saves this checkpoint and keeps the dialog's own confirm from firing.
    const submitOnEnter = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || (event.target as HTMLElement).tagName !== 'INPUT') return;
        event.preventDefault();
        event.stopPropagation();
        void submit();
    };

    return (
        <Box onKeyDown={submitOnEnter} sx={{ display: 'grid', gap: 1.25, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <TextField size="small" label="Step" value={form.name} placeholder="Act II done" sx={{ flex: '2 1 200px' }} required
                           error={Boolean(fields.errorFor('name'))} helperText={fields.errorFor('name')} onBlur={() => fields.touch('name')}
                           inputProps={{ maxLength: 120 }} onChange={event => update({ name: event.target.value })} />
                <AppDateField label="Date" value={form.targetDate} sx={DATE_FIELD} fullWidth={false}
                              helperText="Optional" onChange={targetDate => update({ targetDate })} />
            </Box>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <TextField select size="small" label="Measured by" value={definition ? form.statDefinitionId : ''} sx={{ flex: '2 1 200px' }} required
                           error={Boolean(fields.errorFor('stat'))} helperText={fields.errorFor('stat')} onBlur={() => fields.touch('stat')}
                           onChange={event => update({ statDefinitionId: event.target.value, valueSource: 'VALUE' })}>
                    {options.map(option => <MenuItem key={option.definition.id} value={option.definition.id}>{option.label}</MenuItem>)}
                </TextField>
                {(definition?.additionalInputTypes?.length ?? 0) > 0 && (
                    <TextField select size="small" label="Measure" value={form.valueSource} sx={{ width: 130 }}
                               onChange={event => update({ valueSource: event.target.value })}>
                        <MenuItem value="VALUE">{SOURCE_LABELS[definition?.type ?? ''] ?? 'Value'}</MenuItem>
                        {definition?.additionalInputTypes?.map(source => <MenuItem key={source} value={source}>{SOURCE_LABELS[source] ?? source}</MenuItem>)}
                    </TextField>
                )}
                <TextField select size="small" label="Count" value={form.aggregation} sx={{ flex: '2 1 200px' }}
                           helperText={AGGREGATION_OPTIONS.find(option => option.value === form.aggregation)?.help}
                           onChange={event => update({ aggregation: event.target.value as CheckpointAggregation })}>
                    {AGGREGATION_OPTIONS.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                </TextField>
            </Box>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <TextField size="small" label={unit ? `Reached at (${unit})` : 'Reached at'} value={form.target} sx={{ flex: '1 1 140px' }} required
                           error={Boolean(fields.errorFor('target'))} helperText={fields.errorFor('target')} onBlur={() => fields.touch('target')}
                           inputProps={{ inputMode: 'decimal' }} onChange={event => update({ target: event.target.value })} />
                {form.aggregation !== 'LATEST' && (
                    <TextField size="small" label="Already done" value={form.baseline} sx={{ flex: '1 1 140px' }}
                               error={Boolean(fields.errorFor('baseline'))} onBlur={() => fields.touch('baseline')}
                               helperText={fields.errorFor('baseline') ?? 'Progress from before you logged it'} inputProps={{ inputMode: 'decimal' }}
                               onChange={event => update({ baseline: event.target.value })} />
                )}
                <AppDateField label="Counting from" value={form.countFrom} sx={DATE_FIELD} fullWidth={false}
                              error={Boolean(fields.errorFor('countFrom'))} helperText={fields.errorFor('countFrom')} onBlur={() => fields.touch('countFrom')}
                              onChange={countFrom => update({ countFrom })} />
            </Box>
            {error && <Alert severity="error">{error}</Alert>}
            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                <Button size="small" onClick={onCancel} sx={{ textTransform: 'none' }}>Cancel</Button>
                <Button size="small" variant="contained" onClick={submit} disabled={saving} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    {submitLabel}
                </Button>
            </Box>
        </Box>
    );
}
