/** A shortcut may act: nobody is typing, and nothing lies over the page. */
export function isFree(event: KeyboardEvent): boolean {
    const { target } = event;

    return (
        !event.defaultPrevented &&
        !event.repeat &&
        !(
            target instanceof HTMLElement &&
            (target.isContentEditable ||
                target.matches('input, textarea, select'))
        ) &&
        document.querySelector('[role="dialog"]') === null
    );
}

/**
 * Cmd/Ctrl+Z for the page and not for a text field. After Stop the empty task line has the
 * focus: as long as nothing was typed in it (data-untouched), it has nothing to undo itself.
 */
export function isPageUndo(event: KeyboardEvent): boolean {
    const { target } = event;
    const untouched =
        target instanceof HTMLElement &&
        target.dataset.untouched !== undefined &&
        !event.defaultPrevented &&
        !event.repeat;

    return (
        event.key.toLowerCase() === 'z' &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        (untouched || isFree(event))
    );
}

export const undoKeys = (): string =>
    /^(Mac|iP)/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z';
