import { ReactNode } from 'react';
import { Box, Button, ButtonBase, Stack, Typography } from '@mui/material';

export interface SettingsNavItem {
    id: string;
    label: string;
    icon: ReactNode;
}

interface SettingsSectionNavProps {
    items: SettingsNavItem[];
    activeId: string;
    allCollapsed: boolean;
    onSelect: (id: string) => void;
    onToggleAll: () => void;
}

export function SettingsSectionNav({
    items,
    activeId,
    allCollapsed,
    onSelect,
    onToggleAll,
}: SettingsSectionNavProps) {
    return (
        <>
            {/* Compact horizontal jump bar on narrow screens */}
            <Box
                component="nav"
                aria-label="Settings sections"
                sx={{
                    display: { xs: 'flex', lg: 'none' },
                    alignItems: 'center',
                    gap: 0.75,
                    overflowX: 'auto',
                    pb: 0.5,
                    mb: 2,
                    scrollbarWidth: 'none',
                    '&::-webkit-scrollbar': { display: 'none' },
                }}
            >
                {items.map(item => {
                    const active = item.id === activeId;
                    return (
                        <ButtonBase
                            key={item.id}
                            type="button"
                            onClick={() => onSelect(item.id)}
                            aria-current={active ? 'location' : undefined}
                            sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.75,
                                px: 1.25,
                                py: 0.65,
                                borderRadius: 2,
                                flexShrink: 0,
                                fontSize: '0.82rem',
                                fontWeight: active ? 600 : 500,
                                color: active ? 'text.primary' : 'text.secondary',
                                backgroundColor: active ? 'background.paper' : 'transparent',
                                boxShadow: active ? '0 1px 6px rgba(0,0,0,0.06)' : 'none',
                                '&:hover': { backgroundColor: 'action.hover', color: 'text.primary' },
                            }}
                        >
                            {item.icon}
                            <span>{item.label}</span>
                        </ButtonBase>
                    );
                })}
            </Box>

            {/* Sticky side view on desktop, placed to the left of the centered settings column */}
            <Box
                component="nav"
                aria-label="Settings sections"
                sx={{
                    display: { xs: 'none', lg: 'flex' },
                    flexDirection: 'column',
                    width: 204,
                    position: 'sticky',
                    top: 84,
                    alignSelf: 'flex-start',
                }}
            >
                <Typography
                    variant="overline"
                    color="text.secondary"
                    sx={{ px: 1.25, mb: 0.75, fontWeight: 600, letterSpacing: '0.08em', textAlign: 'left' }}
                >
                    Sections
                </Typography>
                <Stack spacing={0.25}>
                    {items.map(item => {
                        const active = item.id === activeId;
                        return (
                            <ButtonBase
                                key={item.id}
                                type="button"
                                onClick={() => onSelect(item.id)}
                                aria-current={active ? 'location' : undefined}
                                sx={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-start',
                                    gap: 1,
                                    px: 1.25,
                                    py: 0.85,
                                    borderRadius: 2,
                                    textAlign: 'left',
                                    color: active ? 'text.primary' : 'text.secondary',
                                    backgroundColor: active ? 'background.paper' : 'transparent',
                                    boxShadow: active ? '0 1px 8px rgba(0,0,0,0.05)' : 'none',
                                    transition: 'background-color 150ms ease, color 150ms ease',
                                    '&:hover': {
                                        backgroundColor: active ? 'background.paper' : 'action.hover',
                                        color: 'text.primary',
                                    },
                                }}
                            >
                                <Box sx={{ display: 'flex', color: active ? 'primary.main' : 'text.secondary', flexShrink: 0 }}>
                                    {item.icon}
                                </Box>
                                <Typography
                                    variant="body2"
                                    noWrap
                                    sx={{ fontWeight: active ? 600 : 500, fontSize: '0.86rem' }}
                                >
                                    {item.label}
                                </Typography>
                            </ButtonBase>
                        );
                    })}
                </Stack>
                <Box sx={{ mt: 1.5, pt: 1.25, px: 0.5, borderTop: theme => `1px solid ${theme.palette.divider}` }}>
                    <Button
                        size="small"
                        color="inherit"
                        onClick={onToggleAll}
                        sx={{
                            textTransform: 'none',
                            color: 'text.secondary',
                            fontSize: '0.8rem',
                            px: 1,
                            '&:hover': { color: 'text.primary' },
                        }}
                    >
                        {allCollapsed ? 'Expand all' : 'Collapse all'}
                    </Button>
                </Box>
            </Box>
        </>
    );
}
