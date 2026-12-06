import { ReactNode, useEffect, useRef } from 'react';

const EXIT_MS = 280;

/**
 * Lets a Home card (a nudge, the morning question, an attention card) animate away when it closes,
 * so what is below slides up instead of jumping. The cards decide for themselves when to render
 * nothing, so this keeps a copy of the card's last look and fades and folds that copy away once
 * the card's own content is gone.
 *
 * Limitation: the copy is inert (no handlers), which is fine for the few hundred milliseconds it
 * shows. Changes made only through DOM properties, such as text typed into an input, are not copied.
 */
export function CardExit({ children }: { children: ReactNode }) {
    const live = useRef<HTMLDivElement>(null);
    const ghost = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const element = live.current;
        const leaving = ghost.current;
        if (!element || !leaving || typeof MutationObserver === 'undefined') return;
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        let snapshot: Node | null = null;
        let height = 0;
        let animation: Animation | null = null;

        const play = (copy: Node, from: number) => {
            if (still || typeof leaving.animate !== 'function') return;
            animation?.cancel();
            leaving.replaceChildren(...Array.from(copy.childNodes));
            animation = leaving.animate([
                { height: `${from}px`, opacity: 1, transform: 'translateY(0)' },
                { height: '0px', opacity: 0, transform: 'translateY(-8px)' },
            ], { duration: EXIT_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
            animation.onfinish = () => leaving.replaceChildren();
            animation.oncancel = () => leaving.replaceChildren();
        };
        const capture = () => {
            if (element.childElementCount > 0) {
                snapshot = element.cloneNode(true);
                height = element.offsetHeight;
                // A card coming back replaces the copy still leaving.
                animation?.cancel();
            } else if (snapshot) {
                play(snapshot, height);
                snapshot = null;
            }
        };
        capture();
        const observer = new MutationObserver(capture);
        observer.observe(element, { childList: true, subtree: true, characterData: true });
        return () => {
            observer.disconnect();
            animation?.cancel();
        };
    }, []);

    return (
        <>
            <div ref={live} style={{ display: 'flow-root' }}>{children}</div>
            <div ref={ghost} aria-hidden style={{ display: 'flow-root', overflow: 'hidden', pointerEvents: 'none' }} />
        </>
    );
}
