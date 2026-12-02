/** What the builder's side panel is showing. Signal inputs are edited in a popup instead, see `SignalInputPopover`. */
export type BuilderSelection =
    | { kind: 'none' }
    | { kind: 'destination'; id: string }
    | { kind: 'step'; id: string; destinationId: string };

export const NOTHING_SELECTED: BuilderSelection = { kind: 'none' };
