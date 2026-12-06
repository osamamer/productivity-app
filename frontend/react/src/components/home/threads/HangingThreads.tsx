import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, ButtonBase, IconButton, Tooltip, Typography, useMediaQuery } from '@mui/material';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import { attentionStateDetails } from '../../mental-threads/mentalThreadPresentation';
import { useOpenThreads } from '../attention/useOpenThreads';
import { hangingThreads, naturalLength } from './threadLayout';
import { homeThreadsHidden, setHomeThreadsHidden } from './homeThreadsVisibility';
import { restingPath, useHangingRopes } from './useHangingRopes';

const LEFT = 72;
const SPACING = 46;
const LABEL_WIDTH = 88;
// What stays poking out of the top edge while the threads are reeled in.
const STUB = 9;
// The page pads its content; the threads start above that, at the very top of the page.
const PAGE_PADDING = 16;

/**
 * The open mental threads taking the most space, hanging as strings from the top of Home on the left:
 * coloured by their attention state, as thick as the load they carry. They sway in a soft breeze and
 * the pointer brushes them aside. Clicking one opens it. Hiding reels them up into the top edge,
 * leaving short stubs that let them drop again. During a focus session (`focusing`) they reel up by
 * themselves and drop again after. Shown only where the page has room beside the tasks.
 */
export function HangingThreads({ focusing = false }: { focusing?: boolean }) {
    const navigate = useNavigate();
    const threads = useOpenThreads();
    const [hiddenByChoice, setHidden] = useState(homeThreadsHidden);
    const hidden = hiddenByChoice || focusing;
    const still = useMediaQuery('(prefers-reduced-motion: reduce)');
    const area = useRef<HTMLDivElement>(null);
    const hung = hangingThreads(threads);
    const specs = hung.map((item, index) => ({
        id: item.thread.id,
        x: LEFT + index * SPACING,
        length: item.length,
        phase: naturalLength(item.thread.id) / 7,
        // Thicker threads carry more and hang heavier: the breeze and the pointer move them less.
        heaviness: 1 + (item.width - 1) * 0.8,
    }));
    const elementsFor = useHangingRopes(specs, hidden, STUB, still, area);
    if (!hung.length) return null;

    const toggle = (next: boolean) => {
        setHomeThreadsHidden(next);
        setHidden(next);
    };
    const width = LEFT + (hung.length - 1) * SPACING + LABEL_WIDTH;
    const height = Math.max(...hung.map(item => item.length)) + 80;

    return (
        <Box
            ref={area}
            data-testid="hanging-threads"
            onClick={event => event.stopPropagation()}
            sx={{
                position: 'absolute',
                top: -PAGE_PADDING,
                left: 0,
                width,
                height: 0,
                zIndex: 2,
                '@container (max-width: 900px)': { display: 'none' },
                '&:hover .hide-threads, &:focus-within .hide-threads': { opacity: 1 },
            }}
        >
            <svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden>
                {hung.map((item, index) => {
                    const color = attentionStateDetails[item.thread.attentionState].color;
                    const resting = restingPath(specs[index].x, hidden ? STUB : item.length);
                    const elements = elementsFor(item.thread.id);
                    return (
                        <g key={item.thread.id}>
                            <path ref={node => { elements.hit = node; }} d={resting} stroke="transparent" strokeWidth={16} fill="none"
                                  style={{ pointerEvents: hidden ? 'none' : 'stroke', cursor: 'pointer' }}
                                  onClick={() => navigate(`/mental-threads?thread=${item.thread.id}`)} />
                            <path ref={node => { elements.strand = node; }} d={resting} stroke={color} strokeWidth={item.width}
                                  strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.9} />
                            <circle ref={node => { elements.knot = node; }} cx={specs[index].x} cy={hidden ? STUB : item.length}
                                    r={item.width * 0.65 + 1.4} fill={color} opacity={hidden ? 0 : 1} style={{ transition: 'opacity 250ms' }} />
                        </g>
                    );
                })}
            </svg>
            {hung.map((item, index) => {
                const state = attentionStateDetails[item.thread.attentionState];
                const elements = elementsFor(item.thread.id);
                return (
                    <Tooltip key={item.thread.id} placement="right" disableInteractive title={`${state.label} · load ${item.thread.currentMentalLoad}/10`}>
                        <ButtonBase
                            ref={node => { elements.label = node; }}
                            aria-label={`${item.thread.title}: ${state.label}, load ${item.thread.currentMentalLoad} of 10`}
                            tabIndex={hidden ? -1 : 0}
                            aria-hidden={hidden || undefined}
                            onClick={() => navigate(`/mental-threads?thread=${item.thread.id}`)}
                            style={{ transform: `translate(${specs[index].x}px, ${item.length}px) translateX(-50%)` }}
                            sx={{
                                position: 'absolute',
                                top: 6,
                                left: 0,
                                width: LABEL_WIDTH,
                                px: 0.5,
                                borderRadius: 1,
                                opacity: hidden ? 0 : 1,
                                pointerEvents: hidden ? 'none' : 'auto',
                                transition: 'opacity 250ms',
                                willChange: 'transform',
                                color: 'text.secondary',
                                '&:hover, &.Mui-focusVisible': { color: 'text.primary' },
                            }}
                        >
                            <Typography variant="caption" sx={{
                                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                                textAlign: 'center', lineHeight: 1.25, color: 'inherit',
                            }}>
                                {item.thread.title}
                            </Typography>
                        </ButtonBase>
                    </Tooltip>
                );
            })}
            {focusing ? null : hidden ? (
                <ButtonBase
                    aria-label="Show threads"
                    onClick={() => toggle(false)}
                    sx={{ position: 'absolute', top: 0, left: LEFT - 16, width: (hung.length - 1) * SPACING + 32, height: STUB + 12, borderRadius: 1 }}
                />
            ) : (
                <IconButton
                    className="hide-threads"
                    size="small"
                    aria-label="Hide threads"
                    onClick={() => toggle(true)}
                    sx={{ position: 'absolute', top: PAGE_PADDING, left: LEFT + (hung.length - 1) * SPACING + 22, opacity: 0, transition: 'opacity 160ms', color: 'text.secondary' }}
                >
                    <VisibilityOffRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
            )}
        </Box>
    );
}
