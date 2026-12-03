import { useState } from 'react';
import { Checkbox, SvgIcon, type CheckboxProps } from '@mui/material';
import { checkDraw, checkPop } from './taskCompletionMotion';

function CheckedIcon({ animate }: { animate: boolean }) {
    return (
        <SvgIcon
            fontSize="small"
            sx={animate ? {
                animation: `${checkPop} 300ms cubic-bezier(0.22, 1, 0.36, 1)`,
                '& .check-mark': { animation: `${checkDraw} 220ms 70ms ease-out backwards` },
                '@media (prefers-reduced-motion: reduce)': { animation: 'none', '& .check-mark': { animation: 'none' } },
            } : undefined}
        >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <SvgCheckMark />
        </SvgIcon>
    );
}

function SvgCheckMark() {
    return (
        <path
            className="check-mark"
            d="M6.2 12.2 10 16l7.8-7.8"
            fill="none"
            stroke="var(--task-check-mark)"
            strokeWidth="2.2"
            pathLength={1}
            strokeDasharray="1"
        />
    );
}

type TaskCheckboxProps = Omit<CheckboxProps, 'checked' | 'icon' | 'checkedIcon' | 'size'> & { checked: boolean };

/** A task's checkbox: the check pops and draws itself when the task is completed, not when the page loads. */
export function TaskCheckbox({ checked, sx, ...props }: TaskCheckboxProps) {
    const [initiallyChecked] = useState(checked);
    const [changed, setChanged] = useState(false);
    if (!changed && checked !== initiallyChecked) setChanged(true);

    return (
        <Checkbox
            {...props}
            size="small"
            checked={checked}
            checkedIcon={<CheckedIcon animate={changed} />}
            sx={[
                theme => ({ '--task-check-mark': theme.palette.background.paper }),
                ...(Array.isArray(sx) ? sx : [sx]),
            ]}
        />
    );
}
