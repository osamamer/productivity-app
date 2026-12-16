import { ReactNode, useState } from 'react';
import { Box, ButtonBase, Collapse, Typography } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { sectionCardSx } from './settingsStyles';

export interface SettingsSectionProps {
    id?: string;
    expanded?: boolean;
    onToggle?: () => void;
}

interface SettingsSectionCardProps extends SettingsSectionProps {
    title: string;
    icon: ReactNode;
    defaultExpanded?: boolean;
    children: ReactNode;
}

export function SettingsSectionCard({
    id,
    title,
    icon,
    expanded,
    defaultExpanded = true,
    onToggle,
    children,
}: SettingsSectionCardProps) {
    const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
    const isExpanded = expanded ?? uncontrolledExpanded;
    const handleToggle = onToggle ?? (() => setUncontrolledExpanded(previous => !previous));
    const contentId = id ? `${id}-content` : undefined;

    return (
        <Box
            id={id}
            sx={{
                ...sectionCardSx,
                px: 0,
                py: 0,
                overflow: 'hidden',
                scrollMarginTop: 88,
            }}
        >
            <ButtonBase
                type="button"
                onClick={handleToggle}
                aria-expanded={isExpanded}
                aria-controls={contentId}
                sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1.5,
                    px: 2.5,
                    py: 2,
                    textAlign: 'left',
                    transition: 'background-color 150ms ease',
                    '&:hover': {
                        backgroundColor: 'action.hover',
                    },
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                    {icon}
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap>
                        {title}
                    </Typography>
                </Box>
                <ExpandMoreRoundedIcon
                    sx={{
                        fontSize: 20,
                        color: 'text.secondary',
                        flexShrink: 0,
                        transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 200ms ease',
                    }}
                />
            </ButtonBase>
            <Collapse in={isExpanded} timeout="auto">
                <Box id={contentId} sx={{ px: 2.5, pb: 2.25, pt: 0.25 }}>
                    {children}
                </Box>
            </Collapse>
        </Box>
    );
}
