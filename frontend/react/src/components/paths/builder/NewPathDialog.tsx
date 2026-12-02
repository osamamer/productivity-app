import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useFieldErrors } from '../../../hooks/useFieldErrors';
import { pathService } from '../../../services/api/pathService';
import type { Path } from '../../../types/Path';
import { PATH_COLORS } from '../pathIcons';

interface Props {
    existingPaths: number;
    onClose: () => void;
    onCreated: (path: Path) => void;
}

/** Just a name and a colour; everything else is set up on the path's own page. */
export function NewPathDialog({ existingPaths, onClose, onCreated }: Props) {
    const [name, setName] = useState('');
    const [color, setColor] = useState(PATH_COLORS[existingPaths % PATH_COLORS.length]);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const fields = useFieldErrors<'name'>({ name: name.trim() ? undefined : 'Give the path a name' });

    const create = async (event: FormEvent) => {
        event.preventDefault();
        if (!fields.touchAll()) return;
        setSaving(true);
        setError(null);
        try {
            onCreated(await pathService.createPath({ name: name.trim(), color }));
        } catch (createError) {
            console.error('Could not create the path:', createError);
            setError(createError instanceof Error ? createError.message : 'Could not create the path.');
            setSaving(false);
        }
    };

    return (
        <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="new-path-title"
                PaperProps={{ component: 'form', onSubmit: create }}>
            <DialogTitle id="new-path-title">New path</DialogTitle>
            <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
                <TextField label="Name" value={name} autoFocus placeholder="Writer, Body, Money…" inputProps={{ maxLength: 60 }} required
                           error={Boolean(fields.errorFor('name'))} helperText={fields.errorFor('name')} onBlur={() => fields.touch('name')}
                           onChange={event => setName(event.target.value)} />
                <Box>
                    <Typography variant="caption" color="text.secondary">Colour</Typography>
                    <Box sx={{ display: 'flex', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
                        {PATH_COLORS.map(option => (
                            <Box key={option} component="button" type="button" aria-label={`Colour ${option}`} aria-pressed={color === option}
                                 onClick={() => setColor(option)}
                                 sx={{ width: 28, height: 28, borderRadius: '50%', border: 0, cursor: 'pointer', background: option,
                                     outline: color === option ? '2px solid' : 'none', outlineColor: 'text.primary', outlineOffset: 2 }} />
                        ))}
                    </Box>
                </Box>
                <Typography variant="body2" color="text.secondary">Next you’ll set up its road: the stats that show you’re on it and where it’s going.</Typography>
                {error && <Alert severity="error">{error}</Alert>}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2 }}>
                <Button onClick={onClose} sx={{ textTransform: 'none' }}>Cancel</Button>
                <Button type="submit" variant="contained" disabled={saving} sx={{ textTransform: 'none', fontWeight: 700 }}>Create path</Button>
            </DialogActions>
        </Dialog>
    );
}
