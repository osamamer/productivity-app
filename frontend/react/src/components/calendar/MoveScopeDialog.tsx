import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import type { MoveScope } from './eventMove';

/** Asks whether moving a date of a repeating event moves just that date or every date. */
export function MoveScopeDialog({ title, onChoose }: { title: string | null; onChoose: (scope: MoveScope | null) => void }) {
    return (
        <Dialog open={title !== null} onClose={() => onChoose(null)} maxWidth="xs">
            <DialogTitle>Move a repeating event</DialogTitle>
            <DialogContent>
                <DialogContentText>“{title}” repeats. Move only this date, or every date the same way?</DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => onChoose(null)}>Cancel</Button>
                <Button onClick={() => onChoose('all')}>All occurrences</Button>
                <Button variant="contained" autoFocus onClick={() => onChoose('occurrence')}>This occurrence</Button>
            </DialogActions>
        </Dialog>
    );
}
