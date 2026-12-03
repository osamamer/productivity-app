import { ReactNode, useState } from 'react';
import { Avatar, Box, ButtonBase, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import { ActivityColor } from '../../types/Activity';
import { ACTIVITY_COLORS } from '../activity/activityColors';
import { formatScreenDuration } from '../day/screenTimeText';
import { activityIcon } from './activityIcon';
import { leisureSuggestions } from './leisureSuggestions';
import { AppSuggestion } from './leisureScreenTime';

const SHOWN = 6;

function SuggestionTile({ label, caption, color, icon, busy, onClick }: {
    label: string;
    caption?: string;
    color: string;
    icon: ReactNode;
    busy: boolean;
    onClick: () => void;
}) {
    return (
        <ButtonBase
            aria-label={`Add ${label}`}
            disabled={busy}
            onClick={onClick}
            sx={{
                position: 'relative', flexDirection: 'column', gap: 0.75, py: 2, px: 1, borderRadius: 3,
                border: '1.5px dashed', borderColor: alpha(color, 0.45), color: 'text.secondary',
                transition: 'background-color 160ms ease, color 160ms ease, transform 160ms ease',
                '& .suggestion-add': { opacity: 0, transition: 'opacity 160ms ease' },
                '&:hover': { backgroundColor: alpha(color, 0.1), color: 'text.primary', transform: 'translateY(-2px)' },
                '&:hover .suggestion-add': { opacity: 1 },
            }}
        >
            {icon}
            <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{label}</Typography>
            {caption && <Typography variant="caption" color="text.secondary" sx={{ mt: -0.5 }}>{caption}</Typography>}
            <AddRounded className="suggestion-add" sx={{ position: 'absolute', top: 6, right: 6, fontSize: '1rem' }} />
        </ButtonBase>
    );
}

/**
 * Ideas for activities: first the leisure apps used today that count towards nothing yet (adding
 * one connects it, so its time shows by itself), then things to try that you do not do yet.
 */
export function SuggestedActivities({ activityNames, hour, apps, onAddIdea, onAddApp }: {
    activityNames: string[];
    hour: number;
    apps: AppSuggestion[];
    onAddIdea: (name: string, color: ActivityColor) => Promise<void>;
    onAddApp: (suggestion: AppSuggestion) => Promise<void>;
}) {
    const [busy, setBusy] = useState(false);
    const ideas = leisureSuggestions(activityNames, hour, Math.max(0, SHOWN - apps.length));
    if (apps.length === 0 && ideas.length === 0) return null;

    const run = (action: () => Promise<void>) => {
        setBusy(true);
        void action().finally(() => setBusy(false));
    };

    return (
        <Box sx={{ mt: 5 }}>
            <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mb: 1.5, letterSpacing: 1.2, textAlign: 'left' }}>
                Suggested
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 1.5 }}>
                {apps.map(suggestion => (
                    <SuggestionTile
                        key={suggestion.app.id}
                        label={suggestion.app.name}
                        caption={`${formatScreenDuration(suggestion.ms)} today`}
                        color={ACTIVITY_COLORS.violet}
                        busy={busy}
                        icon={<Avatar src={suggestion.app.icon ?? undefined} alt="" sx={{ width: 30, height: 30 }}>{suggestion.app.name.slice(0, 1)}</Avatar>}
                        onClick={() => run(() => onAddApp(suggestion))}
                    />
                ))}
                {ideas.map(({ name, color }) => {
                    const { Icon } = activityIcon(name);
                    return (
                        <SuggestionTile
                            key={name}
                            label={name}
                            color={ACTIVITY_COLORS[color]}
                            busy={busy}
                            icon={<Icon sx={{ fontSize: 30, color: ACTIVITY_COLORS[color] }} />}
                            onClick={() => run(() => onAddIdea(name, color))}
                        />
                    );
                })}
            </Box>
        </Box>
    );
}
