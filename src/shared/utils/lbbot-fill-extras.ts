/**
 * B-650 / S-161 (contract C-5, C-9): the three per-fill fields of a refusal on names, read off a
 * fill status (main's `toFillStatus`) or a hub `fill` frame (the renderer's `fillFrameToStatus`)
 * by one rule. A key the body does not carry stays absent (an older lb-bot or hub: "not known"),
 * and a key it carries is the truth, `false` and `""` included. Pure and import-free.
 */
export interface FillRefusalFields {
    /** lb-bot will start the "download it anyway" of this fill (admin only; C-5). */
    forceable?: boolean;
    /** The fill's current source was asked for at the person's word, filed under its own titles. */
    overruleNames?: boolean;
    /** Why the fill was refused beyond its `failureKind`: `"other_versions"`, or `""`. */
    refusal?: string;
}

export const fillRefusalFields = (data: Record<string, unknown>): FillRefusalFields => ({
    ...(typeof data.forceable === 'boolean' ? { forceable: data.forceable } : {}),
    ...(typeof data.overruleNames === 'boolean' ? { overruleNames: data.overruleNames } : {}),
    ...(typeof data.refusal === 'string' ? { refusal: data.refusal } : {}),
});
