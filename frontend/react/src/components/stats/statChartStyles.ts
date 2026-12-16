/** The value tooltip every stat chart uses: a themed card, not MUI's default grey label. */
export const statChartTooltipSlotProps = {
    tooltip: {
        sx: {
            bgcolor: 'background.paper',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            boxShadow: 4,
            color: 'text.primary',
            fontSize: 12,
            lineHeight: 1.35,
            px: 1,
            py: 0.75,
        },
    },
    arrow: { sx: { color: 'background.paper' } },
};

/**
 * Moves a bar or dot smoothly when its own value changes (a value just logged), never on
 * first draw, and not at all for people who asked for less motion.
 */
export function statValueChangeTransition(property: 'height' | 'left') {
    return {
        transition: `${property} 280ms cubic-bezier(0.22, 1, 0.36, 1), filter 120ms ease`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    };
}
