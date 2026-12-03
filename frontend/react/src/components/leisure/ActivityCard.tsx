import { MouseEvent } from 'react';
import { Avatar, AvatarGroup, Box, ButtonBase, Typography } from '@mui/material';
import { alpha, keyframes } from '@mui/material/styles';
import { UsageApp } from '../../services/desktop';
import { activityIcon } from './activityIcon';

export type CardAnchor = { top: number; left: number };

const pulse = keyframes`
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.6); opacity: 0.4; }
`;

const appear = keyframes`
    from { transform: scale(0.94); opacity: 0; }
    to { transform: none; opacity: 1; }
`;

function anchorBelow(event: MouseEvent<HTMLElement>): CardAnchor {
    const rect = event.currentTarget.getBoundingClientRect();
    return { top: rect.bottom + 8, left: rect.left };
}

/**
 * One activity on the leisure home as a big tile: its icon, name, time today and the apps that
 * count towards it. Clicking it opens its settings.
 */
export function ActivityCard({ name, color, subtitle, live, apps, onOpen }: {
    name: string;
    color: string;
    subtitle: string | null;
    // Going on right now, through one of its apps or a timer.
    live: boolean;
    apps: UsageApp[];
    onOpen: (anchor: CardAnchor) => void;
}) {
    const { Icon } = activityIcon(name);
    return (
        <ButtonBase
            aria-label={name}
            onClick={event => onOpen(anchorBelow(event))}
            sx={theme => ({
                width: '100%',
                minHeight: 156,
                p: 2,
                borderRadius: 4,
                flexDirection: 'column',
                alignItems: 'stretch',
                justifyContent: 'space-between',
                textAlign: 'left',
                color: 'text.primary',
                animation: `${appear} 260ms ease-out`,
                background: `linear-gradient(150deg, ${alpha(color, theme.palette.mode === 'dark' ? 0.32 : 0.22)}, ${alpha(color, 0.06)})`,
                border: live ? `2px solid ${color}` : `1px solid ${alpha(color, 0.3)}`,
                transition: 'transform 180ms ease, box-shadow 180ms ease',
                '&:hover': { transform: 'translateY(-3px)', boxShadow: `0 10px 24px ${alpha(color, 0.25)}` },
                '&:hover .activity-card-icon': { transform: 'rotate(-8deg) scale(1.08)' },
            })}
        >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <Box className="activity-card-icon" sx={{
                    width: 56, height: 56, borderRadius: '30%', display: 'grid', placeItems: 'center',
                    backgroundColor: color, color: '#fff', boxShadow: `0 6px 14px ${alpha(color, 0.35)}`,
                    transition: 'transform 220ms cubic-bezier(.34,1.56,.64,1)',
                }}>
                    <Icon sx={{ fontSize: 32 }} />
                </Box>
                {apps.length > 0 && (
                    <AvatarGroup max={3} sx={{ '& .MuiAvatar-root': { width: 22, height: 22, fontSize: '0.7rem', borderColor: 'background.paper' } }}>
                        {apps.map(app => <Avatar key={app.id} src={app.icon ?? undefined} alt={app.name}>{app.name.slice(0, 1)}</Avatar>)}
                    </AvatarGroup>
                )}
            </Box>
            <Box sx={{ mt: 2 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '1.1rem', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{name}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.25 }}>
                    {live && (
                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: color, animation: `${pulse} 1.6s ease-in-out infinite` }} />
                    )}
                    <Typography variant="caption" color="text.secondary">
                        {live ? `Going on now${subtitle ? ` · ${subtitle}` : ''}` : subtitle ?? ' '}
                    </Typography>
                </Box>
            </Box>
        </ButtonBase>
    );
}
