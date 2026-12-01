/** What the builder's side panel is showing. A signal input index of null is a new input being added. */
export type BuilderSelection =
    | { kind: 'none' }
    | { kind: 'destination'; id: string }
    | { kind: 'step'; id: string; destinationId: string }
    | { kind: 'input'; index: number | null };

export const NOTHING_SELECTED: BuilderSelection = { kind: 'none' };
