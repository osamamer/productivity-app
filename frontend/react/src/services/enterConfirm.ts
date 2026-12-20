/**
 * Enter confirms whatever popup is open, anywhere in the app, so popups need no key handling of
 * their own. It presses the popup's confirm button: one marked `data-popup-confirm`, else the
 * submit button, else the filled button, else the only red one. A popup with nothing to confirm
 * closes. Shift+Enter still starts a new line in a multi-line field.
 *
 * Mark a button with CONFIRMS_POPUP when the guess would be wrong, such as when the filled button
 * is the most destructive of several choices.
 *
 * Limitation: a component that handles Enter itself and stops the event keeps it from getting here.
 */
export const CONFIRMS_POPUP = { 'data-popup-confirm': true } as const;

const BUTTON_LIKE = 'button, a[href], [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="gridcell"]';
const NAVIGATION_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

/** The popup on top, or null when there is none or it is a menu or drawer, which pick their own items. */
function topPopup(): HTMLElement | null {
    const open = document.querySelectorAll<HTMLElement>('.MuiModal-root:not(.MuiModal-hidden)');
    const top = open[open.length - 1];
    return top && !top.matches('.MuiMenu-root, .MuiDrawer-root') ? top : null;
}

function confirmButton(popup: HTMLElement, target: HTMLElement): HTMLButtonElement | null {
    const marked = popup.querySelector<HTMLButtonElement>('[data-popup-confirm]');
    if (marked) return marked;
    const form = target.closest('form');
    const submit = (form && popup.contains(form) ? form : popup).querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) return submit;
    const filled = popup.querySelectorAll<HTMLButtonElement>('button.MuiButton-contained');
    if (filled.length) return filled[filled.length - 1];
    const red = popup.querySelectorAll<HTMLButtonElement>('button.MuiButton-colorError');
    return red.length === 1 ? red[0] : null;
}

function isChosen(element: Element): boolean {
    return ['aria-selected', 'aria-pressed', 'aria-checked'].some(name => element.getAttribute(name) === 'true');
}

export function installEnterConfirm(): () => void {
    // A button reached with the keyboard is pressed by Enter; one just clicked is already done with.
    let movedByKeyboard = false;

    const confirm = (event: KeyboardEvent, popup: HTMLElement, target: HTMLElement) => {
        const button = confirmButton(popup, target);
        const focused = target.closest<HTMLElement>(BUTTON_LIKE);
        if (focused && popup.contains(focused) && (!button || (movedByKeyboard && !isChosen(focused)))) return;
        event.preventDefault();
        if (button) button.click();
        else popup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    };

    const isEnter = (event: KeyboardEvent) => event.key === 'Enter' && !event.shiftKey && !event.repeat
        && !event.isComposing && !event.defaultPrevented && event.target instanceof HTMLElement;

    const onKeyDownCapture = (event: KeyboardEvent) => {
        if (NAVIGATION_KEYS.has(event.key)) movedByKeyboard = true;
        // A select that was just used keeps the focus and would open again.
        if (!isEnter(event) || movedByKeyboard) return;
        const target = event.target as HTMLElement;
        const popup = topPopup();
        if (!popup?.contains(target) || !target.matches('.MuiSelect-select[aria-expanded="false"]')) return;
        event.stopPropagation();
        confirm(event, popup, target);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (!isEnter(event)) return;
        const target = event.target as HTMLElement;
        const popup = topPopup();
        if (!popup || target.closest('[role="combobox"][aria-expanded="true"]')) return;
        // Pickers open beside the popup and take Enter themselves; so does rich text.
        if (!popup.contains(target) && target.closest('.MuiPopper-root, .MuiPickerPopper-root')) return;
        if (target.isContentEditable && target.getAttribute('role') !== 'spinbutton') return;
        confirm(event, popup, target);
    };

    const onPointerDown = () => { movedByKeyboard = false; };

    document.addEventListener('keydown', onKeyDownCapture, true);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
        document.removeEventListener('keydown', onKeyDownCapture, true);
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('pointerdown', onPointerDown, true);
    };
}
