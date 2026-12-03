import { useState } from 'react';
import { Box, ButtonBase, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';
import { alpha } from '@mui/material/styles';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import type { HomeTaskSort } from './homeTaskSort';

const OPTIONS = [
    { sort: 'priority', shortLabel: 'Priority', label: 'Sort by priority', hint: 'High to low, earliest first within each priority', Icon: FlagOutlinedIcon },
    { sort: 'time', shortLabel: 'Time', label: 'Sort by time', hint: 'Earliest first', Icon: ScheduleRoundedIcon },
    { sort: 'custom', shortLabel: 'Custom', label: 'Custom', hint: 'Your order, for today', Icon: DragIndicatorRoundedIcon },
] as const;

/**
 * How today's tasks are sorted. Placed against the task input's card: to its left, vertically centred on
 * it; without room there, at the left end of the gap below it.
 */
export function HomeSortPill({ sort, customAvailable, onChange }: {
    sort: HomeTaskSort;
    /** Whether today has a dragged order; Custom is not offered before that. */
    customAvailable: boolean;
    onChange: (sort: HomeTaskSort) => void;
}) {
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
    const current = OPTIONS.find(option => option.sort === sort) ?? OPTIONS[0];

    return (
        <Box
            onClick={event => event.stopPropagation()}
            sx={{
                position: 'absolute',
                top: 'calc(100% + 5px)',
                left: 0,
                zIndex: 2,
                '@container (min-width: 830px)': {
                    top: '50%',
                    left: 'auto',
                    right: 'calc(100% + 28px)',
                    transform: 'translateY(-50%)',
                },
            }}
        >
            <ButtonBase
                aria-label={`Task order: ${current.shortLabel}`}
                aria-haspopup="menu"
                aria-expanded={anchorEl !== null}
                onClick={event => setAnchorEl(event.currentTarget)}
                sx={theme => ({
                    whiteSpace: 'nowrap',
                    height: 30,
                    pl: 1.1,
                    pr: 0.6,
                    gap: 0.5,
                    borderRadius: 999,
                    border: 1,
                    borderColor: 'divider',
                    backgroundColor: 'background.paper',
                    boxShadow: '0 2px 16px rgba(0,0,0,0.06)',
                    color: 'text.secondary',
                    fontFamily: 'inherit',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    transition: 'color 160ms ease, border-color 160ms ease',
                    '&:hover, &[aria-expanded="true"]': {
                        color: 'primary.main',
                        borderColor: alpha(theme.palette.primary.main, 0.35),
                    },
                })}
            >
                <current.Icon sx={{ fontSize: 15, color: 'primary.main' }} />
                {current.shortLabel}
                <KeyboardArrowDownRoundedIcon sx={{ fontSize: 16, opacity: 0.6 }} />
            </ButtonBase>
            <Menu
                anchorEl={anchorEl}
                open={anchorEl !== null}
                onClose={() => setAnchorEl(null)}
                slotProps={{
                    paper: { sx: { mt: 0.75, borderRadius: 3, border: 1, borderColor: 'divider', boxShadow: '0 6px 24px rgba(0,0,0,0.1)' } },
                    list: { dense: true, 'aria-label': 'Sort tasks', sx: { p: 0.5 } },
                }}
            >
                {OPTIONS.filter(option => option.sort !== 'custom' || customAvailable).map(({ sort: option, label, hint, Icon }) => {
                    const selected = option === sort;
                    return (
                        <MenuItem
                            key={option}
                            role="menuitemradio"
                            aria-checked={selected}
                            selected={selected}
                            onClick={() => {
                                onChange(option);
                                setAnchorEl(null);
                            }}
                            sx={{ borderRadius: 2, py: 0.5, pr: 2 }}
                        >
                            <ListItemIcon sx={{ color: selected ? 'primary.main' : 'text.secondary' }}>
                                <Icon sx={{ fontSize: 18 }} />
                            </ListItemIcon>
                            <ListItemText
                                primary={label}
                                secondary={hint}
                                slotProps={{
                                    primary: { sx: { fontSize: '0.82rem', fontWeight: selected ? 700 : 500 } },
                                    secondary: { sx: { fontSize: '0.7rem' } },
                                }}
                            />
                        </MenuItem>
                    );
                })}
            </Menu>
        </Box>
    );
}
