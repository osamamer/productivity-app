import { Popover } from '@mui/material';
import type { ComponentProps } from 'react';
import type { PopupPosition } from './popupPosition';
import { SignalInputPanel } from './SignalInputPanel';

type Props = ComponentProps<typeof SignalInputPanel> & { position: PopupPosition };

/** The signal input editor, opened under the input's stream source. */
export function SignalInputPopover({ position, ...panel }: Props) {
    return (
        <Popover open anchorReference="anchorPosition" anchorPosition={position} onClose={() => panel.onClose(false)}
                 transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                 slotProps={{ paper: { sx: { p: 2, width: 420, maxWidth: 'calc(100vw - 24px)', borderRadius: 3 }, 'aria-label': 'Signal input' } as object }}>
            <SignalInputPanel {...panel} />
        </Popover>
    );
}
