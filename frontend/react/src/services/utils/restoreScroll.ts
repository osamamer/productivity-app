/** Applies `target` to the box, again as its content grows (subtasks arrive late), until the user scrolls it. */
export function restoreScroll(panel: HTMLElement, target: number): () => void {
    let settled = false;
    const apply = () => { if (!settled) panel.scrollTop = target; };
    const settle = () => { settled = true; };
    apply();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    Array.from(panel.children).forEach(child => observer?.observe(child));
    // Rows that were not there yet are not observed for size, so their arrival is watched too.
    const arrivals = typeof MutationObserver === 'undefined' ? null : new MutationObserver(apply);
    arrivals?.observe(panel, { childList: true, subtree: true });
    const timer = window.setTimeout(settle, 1500);
    panel.addEventListener('wheel', settle, { passive: true });
    panel.addEventListener('pointerdown', settle, { passive: true });
    panel.addEventListener('keydown', settle);
    return () => {
        window.clearTimeout(timer);
        observer?.disconnect();
        arrivals?.disconnect();
        panel.removeEventListener('wheel', settle);
        panel.removeEventListener('pointerdown', settle);
        panel.removeEventListener('keydown', settle);
    };
}
