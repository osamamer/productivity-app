import { Popover } from '@mui/material';
import type { ComponentProps } from 'react';
import { SignalInputPanel } from './SignalInputPanel';

type Props = ComponentProps<typeof SignalInputPanel> & { anchor: Element };

/** The signal input editor, opened on the input's stream source. */
export function SignalInputPopover({ anchor, ...panel }: Props) {
    return (
        <Popover open anchorEl={anchor} onClose={() => panel.onClose(false)}
                 anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                 slotProps={{ paper: { sx: { p: 2, width: 420, maxWidth: 'calc(100vw - 24px)', borderRadius: 3, mt: 1 }, 'aria-label': 'Signal input' } as object }}>
            <SignalInputPanel {...panel} />
        </Popover>
    );
}
