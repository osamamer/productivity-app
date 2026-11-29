/** What the builder's side panel is showing. A stat index of null is a new stat being added. */
export type BuilderSelection =
    | { kind: 'none' }
    | { kind: 'destination'; id: string }
    | { kind: 'step'; id: string; destinationId: string }
    | { kind: 'stat'; index: number | null };

export const NOTHING_SELECTED: BuilderSelection = { kind: 'none' };
