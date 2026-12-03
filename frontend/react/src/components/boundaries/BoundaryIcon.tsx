import { Avatar } from '@mui/material';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';

export const BOUNDARY_ICON_SIZE = 30;

interface BoundaryIconProps {
    kind: 'app' | 'site';
    name: string;
    icon: string | null | undefined;
}

/** An app's or site's own icon, or its initial or a globe when there is none or it can't be drawn. */
export function BoundaryIcon({ kind, name, icon }: BoundaryIconProps) {
    return (
        <Avatar
            variant="rounded"
            src={icon ?? undefined}
            alt=""
            slotProps={{ img: { sx: { objectFit: 'contain' } } }}
            sx={{
                width: BOUNDARY_ICON_SIZE,
                height: BOUNDARY_ICON_SIZE,
                bgcolor: icon ? 'transparent' : 'action.hover',
                color: 'text.secondary',
                fontSize: 14,
                borderRadius: 1.5,
            }}
        >
            {kind === 'site' ? <LanguageRoundedIcon fontSize="small" /> : name.slice(0, 1)}
        </Avatar>
    );
}
