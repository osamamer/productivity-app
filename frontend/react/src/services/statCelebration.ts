import confetti from 'canvas-confetti';

export type CelebrationAnchor = HTMLElement | DOMRect;

export type StatFeedbackMark = 'check' | 'cross';

export interface StatFeedbackAnimationOptions {
    mark?: StatFeedbackMark | null;
    color?: string;
}

function feedbackMarkClass(
    mark: StatFeedbackMark | null | undefined,
    defaultMark: StatFeedbackMark,
): string {
    if (mark === null) return '';
    return ` stat-feedback-${mark ?? defaultMark}`;
}

function getOrigin(anchor: CelebrationAnchor | null | undefined): { x?: number; y?: number } {
    if (!anchor) return { y: 0.72 };

    const rect = 'getBoundingClientRect' in anchor ? anchor.getBoundingClientRect() : anchor;
    if (rect.width === 0 && rect.height === 0) return { y: 0.72 };

    return {
        x: Math.max(0, Math.min(1, (rect.left + rect.width / 2) / window.innerWidth)),
        y: Math.max(0, Math.min(1, (rect.top + rect.height / 2) / window.innerHeight)),
    };
}

export function celebrateStatLogged(anchor?: CelebrationAnchor | null): void {
    confetti({
        particleCount: 72,
        spread: 58,
        startVelocity: 30,
        scalar: 0.9,
        origin: getOrigin(anchor),
        colors: ['#1976d2', '#2e7d32', '#ed6c02', '#9c27b0'],
        disableForReducedMotion: true,
    });
}

const PULSE_MS = 1300;
const PULSE_REACH = 11;
const PAINT_WAIT_LIMIT_MS = 150;

/**
 * Runs `start` once the change just made is on screen. Logging a value redraws its whole calendar, and
 * feedback started during that work loses its first frames while its sound plays on.
 */
export function afterNextPaint(start: () => void): void {
    let started = false;
    const startOnce = () => {
        if (started) return;
        started = true;
        start();
    };
    requestAnimationFrame(() => requestAnimationFrame(startOnce));
    // A hidden window draws no frames, but its sound should still play.
    window.setTimeout(startOnce, PAINT_WAIT_LIMIT_MS);
}

function pulseLayer(style: Partial<CSSStyleDeclaration>): HTMLDivElement {
    const layer = document.createElement('div');
    Object.assign(layer.style, {
        position: 'absolute', inset: '0', boxSizing: 'border-box', borderRadius: 'inherit', opacity: '0', ...style,
    });
    return layer;
}

/**
 * Feedback for values that are not a yes or a no: the day's own shape lights up and lets go of two
 * outlines in the colour the day now has. No check or cross, which say nothing about a time.
 * Only transform and opacity move, so it stays smooth while the page is busy saving.
 */
export function pulseStatLogged(anchor?: CelebrationAnchor | null, color = 'currentColor'): void {
    if (!anchor || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const element = 'getBoundingClientRect' in anchor ? anchor : null;
    const rect = element?.getBoundingClientRect() ?? anchor as DOMRect;
    if (rect.width === 0 || rect.height === 0) return;

    const pulse = document.createElement('div');
    pulse.className = 'stat-value-pulse';
    pulse.setAttribute('aria-hidden', 'true');
    Object.assign(pulse.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        borderRadius: element ? getComputedStyle(element).borderRadius : '50%',
        zIndex: '1500',
        pointerEvents: 'none',
    });
    const glow = pulseLayer({ backgroundColor: '#fff' });
    const rings = [0, 1].map(() => pulseLayer({ border: `3px solid ${color}` }));
    pulse.append(glow, ...rings);
    document.body.appendChild(pulse);
    window.setTimeout(() => pulse.remove(), PULSE_MS);

    glow.animate?.([{ opacity: 0 }, { opacity: 0.4, offset: 0.2 }, { opacity: 0 }], { duration: PULSE_MS * 0.6, easing: 'ease-out' });
    const spread = `scale(${1 + 2 * PULSE_REACH / rect.width}, ${1 + 2 * PULSE_REACH / rect.height})`;
    rings.forEach((ring, index) => ring.animate?.([
        { transform: 'scale(1)', opacity: 0 },
        { opacity: 0.95, offset: 0.12 },
        { opacity: 0.7, offset: 0.55 },
        { transform: spread, opacity: 0 },
    ], { duration: PULSE_MS * 0.75, delay: index * PULSE_MS * 0.25, easing: 'cubic-bezier(0.3, 0.5, 0.4, 1)' }));
}

let goodFeedbackStylesAdded = false;

function ensureGoodFeedbackStyles(): void {
    if (goodFeedbackStylesAdded || document.getElementById('stat-good-feedback-styles')) return;

    const style = document.createElement('style');
    style.id = 'stat-good-feedback-styles';
    style.textContent = `
        @keyframes stat-good-feedback {
            0% {
                opacity: 0;
                transform: translate(-50%, -50%) scale(.65);
                box-shadow: 0 0 0 0 color-mix(in srgb, var(--stat-feedback-color, #22C55E) 42%, transparent);
            }
            18% {
                opacity: 1;
                transform: translate(-50%, -50%) scale(1.08);
                box-shadow: 0 0 0 0 color-mix(in srgb, var(--stat-feedback-color, #22C55E) 42%, transparent);
            }
            70% {
                opacity: 1;
                transform: translate(-50%, -50%) scale(1);
                box-shadow: 0 0 0 9px color-mix(in srgb, var(--stat-feedback-color, #22C55E) 0%, transparent);
            }
            100% {
                opacity: 0;
                transform: translate(-50%, -50%) scale(1.08);
                box-shadow: 0 0 0 15px color-mix(in srgb, var(--stat-feedback-color, #22C55E) 0%, transparent);
            }
        }

        .stat-good-feedback {
            position: relative;
            box-sizing: border-box;
            width: 30px;
            height: 30px;
            border: 2px solid currentColor;
            border-radius: 50%;
            background: color-mix(in srgb, var(--stat-feedback-color, #22C55E) 12%, transparent);
            color: var(--stat-feedback-color, #22C55E);
        }

        .stat-good-feedback.stat-feedback-check::before {
            content: '';
            position: absolute;
            top: 4px;
            left: 8px;
            width: 8px;
            height: 14px;
            border: solid currentColor;
            border-width: 0 3px 3px 0;
            border-radius: 1px;
            transform: rotate(45deg);
        }

        .stat-good-feedback.stat-feedback-cross::before,
        .stat-good-feedback.stat-feedback-cross::after {
            content: '';
            position: absolute;
            top: 50%;
            left: 50%;
            width: 14px;
            height: 2px;
            border-radius: 999px;
            background: currentColor;
        }

        .stat-good-feedback.stat-feedback-cross::before {
            transform: translate(-50%, -50%) rotate(45deg);
        }

        .stat-good-feedback.stat-feedback-cross::after {
            transform: translate(-50%, -50%) rotate(-45deg);
        }
    `;
    document.head.appendChild(style);
    goodFeedbackStylesAdded = true;
}

export function affirmStatLogged(
    anchor?: CelebrationAnchor | null,
    options: StatFeedbackAnimationOptions = {},
): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    ensureGoodFeedbackStyles();
    const origin = getOrigin(anchor);
    const animation = document.createElement('div');
    animation.className = `stat-good-feedback${feedbackMarkClass(options.mark, 'check')}`;
    animation.setAttribute('aria-hidden', 'true');
    Object.assign(animation.style, {
        position: 'fixed',
        left: `${(origin.x ?? 0.5) * 100}%`,
        top: `${(origin.y ?? 0.72) * 100}%`,
        zIndex: '1500',
        pointerEvents: 'none',
        filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, .25))',
        animation: 'stat-good-feedback 900ms cubic-bezier(.2, .8, .2, 1) forwards',
        willChange: 'transform, opacity, box-shadow',
    });
    animation.style.setProperty('--stat-feedback-color', options.color ?? '#22C55E');
    document.body.appendChild(animation);
    window.setTimeout(() => animation.remove(), 950);
}

let badFeedbackStylesAdded = false;

function ensureBadFeedbackStyles(): void {
    if (badFeedbackStylesAdded || document.getElementById('stat-bad-feedback-styles')) return;

    const style = document.createElement('style');
    style.id = 'stat-bad-feedback-styles';
    style.textContent = `
        @keyframes stat-bad-feedback {
            0% {
                opacity: 0;
                transform: translate(-50%, -50%) scale(.65);
                box-shadow: 0 0 0 0 color-mix(in srgb, var(--stat-feedback-color, #d32f2f) 42%, transparent);
            }
            18% {
                opacity: 1;
                transform: translate(-50%, -50%) scale(1);
                box-shadow: 0 0 0 0 color-mix(in srgb, var(--stat-feedback-color, #d32f2f) 42%, transparent);
            }
            70% {
                opacity: 1;
                transform: translate(-50%, -50%) scale(1);
                box-shadow: 0 0 0 9px color-mix(in srgb, var(--stat-feedback-color, #d32f2f) 0%, transparent);
            }
            100% {
                opacity: 0;
                transform: translate(-50%, -50%) scale(1.08);
                box-shadow: 0 0 0 15px color-mix(in srgb, var(--stat-feedback-color, #d32f2f) 0%, transparent);
            }
        }

        .stat-bad-feedback {
            position: relative;
            box-sizing: border-box;
            width: 30px;
            height: 30px;
            border: 2px solid currentColor;
            border-radius: 50%;
            background: color-mix(in srgb, var(--stat-feedback-color, #d32f2f) 12%, transparent);
            color: var(--stat-feedback-color, #d32f2f);
        }

        .stat-bad-feedback.stat-feedback-cross::before,
        .stat-bad-feedback.stat-feedback-cross::after {
            content: '';
            position: absolute;
            top: 50%;
            left: 50%;
            width: 14px;
            height: 2px;
            border-radius: 999px;
            background: currentColor;
        }

        .stat-bad-feedback.stat-feedback-cross::before {
            transform: translate(-50%, -50%) rotate(45deg);
        }

        .stat-bad-feedback.stat-feedback-cross::after {
            transform: translate(-50%, -50%) rotate(-45deg);
        }

        .stat-bad-feedback.stat-feedback-check::before {
            content: '';
            position: absolute;
            top: 4px;
            left: 8px;
            width: 8px;
            height: 14px;
            border: solid currentColor;
            border-width: 0 3px 3px 0;
            border-radius: 1px;
            transform: rotate(45deg);
        }
    `;
    document.head.appendChild(style);
    badFeedbackStylesAdded = true;
}

export function reprimandStatLogged(
    anchor?: CelebrationAnchor | null,
    options: StatFeedbackAnimationOptions = {},
): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    ensureBadFeedbackStyles();
    const origin = getOrigin(anchor);
    const animation = document.createElement('div');
    animation.className = `stat-bad-feedback${feedbackMarkClass(options.mark, 'cross')}`;
    animation.setAttribute('aria-hidden', 'true');
    Object.assign(animation.style, {
        position: 'fixed',
        left: `${(origin.x ?? 0.5) * 100}%`,
        top: `${(origin.y ?? 0.72) * 100}%`,
        zIndex: '1500',
        pointerEvents: 'none',
        filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, .25))',
        animation: 'stat-bad-feedback 900ms cubic-bezier(.2, .8, .2, 1) forwards',
        willChange: 'transform, opacity, box-shadow',
    });
    animation.style.setProperty('--stat-feedback-color', options.color ?? '#d32f2f');
    document.body.appendChild(animation);
    window.setTimeout(() => animation.remove(), 950);
}
