import { Box } from '@mui/material';

export interface StrengthBar {
    key: string;
    label: string;
    /** 0 to 1.25, like a week's strength. */
    strength: number;
}

/** Small bars in the path's colour, as tall and as strong as each week's strength, like the road. */
export function StrengthBars({ bars, color, label, height = 56 }: { bars: StrengthBar[]; color: string; label: string; height?: number }) {
    return (
        <Box role="list" aria-label={label} sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.75, height }}>
            {bars.map(bar => (
                <Box key={bar.key} role="listitem" title={bar.label} aria-label={bar.label} sx={{
                    flex: 1, borderRadius: 1, background: color,
                    height: `${Math.max(6, (Math.min(bar.strength, 1.25) / 1.25) * 100)}%`,
                    opacity: bar.strength <= 0 ? 0.15 : 0.3 + 0.7 * Math.min(bar.strength, 1),
                }} />
            ))}
        </Box>
    );
}
