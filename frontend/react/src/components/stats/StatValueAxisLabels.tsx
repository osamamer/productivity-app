import { Box, Typography } from '@mui/material';

interface Props {
    ticks: number[];
    /** Where a tick sits, as a percentage from the bottom of the plot. */
    position: (value: number) => number;
    format: (value: number) => string;
    height: number;
}

/** Y-axis labels centred on their grid lines, beside a plot of the same height. */
export function StatValueAxisLabels({ ticks, position, format, height }: Props) {
    return (
        <Box aria-hidden="true" sx={{ position: 'relative', height }}>
            {ticks.map(value => (
                <Typography
                    key={value}
                    variant="caption"
                    color="text.secondary"
                    sx={{
                        position: 'absolute',
                        right: 0,
                        bottom: `${position(value)}%`,
                        transform: 'translateY(50%)',
                        fontSize: 11,
                        lineHeight: 1,
                        whiteSpace: 'nowrap',
                    }}
                >
                    {format(value)}
                </Typography>
            ))}
        </Box>
    );
}
