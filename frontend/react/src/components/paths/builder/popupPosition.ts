/** Where the popup opens: under the middle of the clicked source, in page coordinates. */
export interface PopupPosition {
    top: number;
    left: number;
}

const GAP = 8;

/**
 * The point under an element's middle. Measured once when the source is clicked: anchoring MUI to
 * the SVG source itself lets the popup paint at the top left for a frame before it is placed.
 */
export function positionUnder(element: Element): PopupPosition {
    const box = element.getBoundingClientRect();
    return { top: box.bottom + GAP, left: box.left + box.width / 2 };
}
