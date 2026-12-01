import { Alert, Box, Button, MenuItem, TextField, Typography } from '@mui/material';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { pathService } from '../../../services/api/pathService';
import type { StatDefinition } from '../../../types/Stats';
import type { Path, SignalCombine, WeekStrength } from '../../../types/Path';
import { useFieldErrors } from '../../../hooks/useFieldErrors';
import { formFromPath, inputFieldErrors, newInput, toSignalDraft, type InputField, type InputForm, type StatOption } from '../pathDraft';
import { SignalInputFields } from '../SignalInputFields';
import { SignalPreviewBars } from '../SignalPreviewBars';

interface Props {
    path: Path;
    /** The stat being edited, or null to add one. */
    index: number | null;
    today: string;
    options: StatOption[];
    definitions: StatDefinition[];
    run: (action: () => Promise<unknown>, failure: string) => Promise<void>;
    /** Closes the editor; `saved` is true after a save or removal. */
    onClose: (saved: boolean) => void;
}

const COMBINE_OPTIONS: { value: SignalCombine; label: string }[] = [
    { value: 'AVERAGE', label: 'Average of the inputs (weighted)' },
    { value: 'WEAKEST', label: 'The weakest input' },
    { value: 'ALL_MET', label: 'Share of inputs met' },
];
const PREVIEW_DELAY_MS = 400;

/** One signal input: a stat and what counts as a good week for it. Shown in a popup on the input's stream. */
export function SignalInputPanel({ path, index, today, options, definitions, run, onClose }: Props) {
    const saved = useMemo(() => formFromPath(path), [path]);
    const firstUnused = options.find(option => !saved.inputs.some(input => input.statDefinitionId === option.definition.id)) ?? options[0];
    const [input, setInput] = useState<InputForm | null>(() => (index === null ? (firstUnused ? newInput(firstUnused.definition) : null) : saved.inputs[index] ?? null));
    const [combineMethod, setCombineMethod] = useState<SignalCombine>(saved.combineMethod);
    const [error, setError] = useState<string | null>(null);
    const [preview, setPreview] = useState<WeekStrength[] | null>(null);
    const fields = useFieldErrors<InputField>(input ? inputFieldErrors(input, definitions) : {});
    const inputs = useMemo(() => {
        if (input === null) return saved.inputs;
        return index === null ? [...saved.inputs, input] : saved.inputs.map((item, at) => (at === index ? input : item));
    }, [saved, input, index]);
    const draft = useMemo(() => toSignalDraft({ ...saved, combineMethod, inputs }, definitions), [saved, combineMethod, inputs, definitions]);

    useEffect(() => {
        if (typeof draft === 'string' || draft.inputs.length === 0) return setPreview(null);
        let cancelled = false;
        const timer = window.setTimeout(() => {
            pathService.previewSignal(draft, today)
                .then(result => { if (!cancelled) setPreview(result.weeks); })
                .catch(previewError => console.warn('Could not preview the signal:', previewError));
        }, PREVIEW_DELAY_MS);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [draft, today]);

    if (!input) {
        return <Typography variant="body2" color="text.secondary">Create a stat on the Statistics page first; a path’s signal is built from stats you log.</Typography>;
    }

    const save = async () => {
        if (!fields.touchAll()) return;
        if (typeof draft === 'string') return setError(draft);
        setError(null);
        await run(() => pathService.updatePath(path.id, { signal: draft }), 'Could not save the signal input');
        onClose(true);
    };

    const remove = async () => {
        const rest = toSignalDraft({ ...saved, inputs: saved.inputs.filter((_, at) => at !== index) }, definitions);
        if (typeof rest === 'string') return setError(rest);
        await run(() => pathService.updatePath(path.id, { signal: rest }), 'Could not remove the signal input');
        onClose(true);
    };

    const submitOnEnter = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || (event.target as HTMLElement).tagName !== 'INPUT') return;
        event.preventDefault();
        void save();
    };

    return (
        <Box sx={{ display: 'grid', gap: 2 }} onKeyDown={submitOnEnter}>
            <Box>
                <Typography variant="overline" color="text.secondary">{index === null ? 'Add a signal input' : 'Signal input'}</Typography>
                <Typography variant="body2" color="text.secondary">A stat and what counts as a good week for it. Each week’s signal strength colours the road.</Typography>
            </Box>
            <SignalInputFields input={input} options={options} showWeight={inputs.length > 1 && combineMethod === 'AVERAGE'}
                               errorFor={fields.errorFor} onTouch={fields.touch}
                               onChange={setInput} onRemove={index === null ? () => onClose(true) : remove} />
            {inputs.length > 1 && (
                <TextField select size="small" label="With the other inputs, a week’s strength is" value={combineMethod}
                           onChange={event => setCombineMethod(event.target.value as SignalCombine)}>
                    {COMBINE_OPTIONS.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                </TextField>
            )}
            {preview && <SignalPreviewBars weeks={preview} color={path.color} />}
            {error && <Alert severity="error">{error}</Alert>}
            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                <Button onClick={() => onClose(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                <Button variant="contained" onClick={save} sx={{ textTransform: 'none', fontWeight: 700 }}>{index === null ? 'Add input' : 'Save input'}</Button>
            </Box>
        </Box>
    );
}
