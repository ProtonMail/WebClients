/**
 * - `tooMuchText`: the file has more text, or needs more requests to the model, than one file may (see
 *   `MAX_IMAGE_LINES` and `getRequestBudget`). Stopping is better than using up the user's allowance on one file.
 * - `notResponding`: the work stopped answering, as a crafted file can make it (see the watchdog in `LayoutClient`).
 */
export type LayoutErrorReason = 'locked' | 'damaged' | 'tooManyPages' | 'unavailable' | 'tooMuchText' | 'notResponding';

export class LayoutError extends Error {
    readonly reason: LayoutErrorReason;

    constructor(reason: LayoutErrorReason) {
        super(reason);
        this.reason = reason;
    }
}
