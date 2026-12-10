import { useEffect, useRef } from 'react';
import { createRope, nudgeRope, puffRope, puffStrength, ropePath, stepRope, stirAir, type Rope } from './ropeSimulation';

export type RopeSpec = { id: string; x: number; length: number; phase: number; heaviness: number };

export type RopeElements = {
    strand: SVGPathElement | null;
    hit: SVGPathElement | null;
    knot: SVGCircleElement | null;
    label: HTMLElement | null;
};

const STEP = 1 / 60;
const WIND = 45;
const MAX_POINTER_SPEED = 1500;
const ANCHOR_Y = -8;
// A string first appears a little short and swinging, so it settles in as the page opens.
const ARRIVAL_SHORTFALL = 0.88;
const ARRIVAL_SWING = 1.6;

/**
 * Runs the strings and draws them straight into their elements every frame; nothing goes through React
 * state, which would re-render Home sixty times a second. `reeled` pulls every string up to `stub`.
 * The pointer pushes strings only while it is over `area`. When `area` moves on screen (the side
 * drawer opening or closing shifts the page) the air it stirs puffs at the strings. Frames stop while the
 * window is hidden.
 */
export function useHangingRopes(specs: RopeSpec[], reeled: boolean, stub: number, still: boolean, area: React.RefObject<HTMLElement | null>) {
    const ropes = useRef(new Map<string, Rope>());
    const elements = useRef(new Map<string, RopeElements>());
    const settings = useRef({ specs, reeled, stub, still });
    settings.current = { specs, reeled, stub, still };

    useEffect(() => {
        if (typeof requestAnimationFrame !== 'function') return;
        let frame = 0;
        let last = performance.now();
        let carry = 0;
        let time = 0;
        let pointer: { x: number; y: number; vx: number; vy: number; at: number } | null = null;
        let lastLeft: number | null = null;
        let air = 0;
        // Page movement not yet handed to the strings; a frame may run no simulation step.
        let unblown = 0;

        const onPointerMove = (event: PointerEvent) => {
            const box = area.current?.getBoundingClientRect();
            if (!box) return;
            const x = event.clientX - box.left;
            const y = event.clientY - box.top;
            const now = performance.now();
            const dt = pointer ? Math.max(1, now - pointer.at) / 1000 : 1;
            // Events bunched into one millisecond would read as an impossibly fast pointer.
            const speed = (distance: number) => Math.max(-MAX_POINTER_SPEED, Math.min(MAX_POINTER_SPEED, distance / dt));
            pointer = pointer
                ? { x, y, vx: speed(x - pointer.x), vy: speed(y - pointer.y), at: now }
                : { x, y, vx: 0, vy: 0, at: now };
        };
        window.addEventListener('pointermove', onPointerMove, { passive: true });

        const tick = (now: number) => {
            const { specs: current, reeled: up, stub: stubLength, still: calm } = settings.current;
            carry = Math.min(carry + (now - last) / 1000, 0.1);
            last = now;
            // The pointer counts only while it is moving.
            const push = !calm && pointer && now - pointer.at < 60 ? pointer : null;
            const box = area.current?.getBoundingClientRect();
            const moved = box && lastLeft !== null && !calm ? box.left - lastLeft : 0;
            if (box) lastLeft = box.left;
            unblown += moved;
            while (carry >= STEP) {
                carry -= STEP;
                time += STEP;
                air = stirAir(air, unblown, STEP);
                const puff = puffStrength(unblown, air);
                unblown = 0;
                for (const spec of current) {
                    let rope = ropes.current.get(spec.id);
                    if (!rope) {
                        const arriving = !up && !calm;
                        rope = createRope(spec.x, ANCHOR_Y, up ? stubLength : spec.length * (arriving ? ARRIVAL_SHORTFALL : 1), spec.phase, spec.heaviness);
                        if (arriving) nudgeRope(rope, ARRIVAL_SWING * Math.sign(Math.sin(spec.phase * 3) || 1));
                        ropes.current.set(spec.id, rope);
                    }
                    rope.anchorX = spec.x;
                    rope.heaviness = spec.heaviness;
                    rope.targetLength = up ? stubLength : spec.length;
                    puffRope(rope, puff);
                    stepRope(rope, STEP, { time, wind: calm ? 0 : WIND, pointer: push });
                }
            }
            for (const spec of current) draw(ropes.current.get(spec.id), elements.current.get(spec.id));
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('pointermove', onPointerMove);
        };
    }, [area]);

    return (id: string) => {
        let entry = elements.current.get(id);
        if (!entry) {
            entry = { strand: null, hit: null, knot: null, label: null };
            elements.current.set(id, entry);
        }
        return entry;
    };
}

function draw(rope: Rope | undefined, element: RopeElements | undefined) {
    if (!rope || !element) return;
    const d = ropePath(rope.points);
    element.strand?.setAttribute('d', d);
    element.hit?.setAttribute('d', d);
    const end = rope.points[rope.points.length - 1];
    element.knot?.setAttribute('cx', end.x.toFixed(1));
    element.knot?.setAttribute('cy', end.y.toFixed(1));
    if (element.label) element.label.style.transform = `translate(${end.x.toFixed(1)}px, ${end.y.toFixed(1)}px) translateX(-50%)`;
}

/** The path a still string is drawn with before the first frame, and in tests. */
export function restingPath(x: number, length: number): string {
    return `M ${x} ${ANCHOR_Y} L ${x} ${length}`;
}
