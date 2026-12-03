import { resolve } from 'node:path';

/** Name of the attachment that carries a story's findings from the scan to the summary reporter. */
export const FINDINGS_ATTACHMENT = 'axe-findings.json';

export const SUMMARY_PATH = resolve(__dirname, '../a11y-summary.json');

export type Impact = 'serious' | 'critical';

export interface Finding {
    rule: string;
    impact: Impact;
    help: string;
    helpUrl: string;
    /** Number of elements that break the rule. */
    elements: number;
    /** CSS selectors of the first elements, never their HTML. */
    targets: string[];
}

export interface SummaryViolation extends Finding {
    /** Storybook entry id, e.g. `components-button--docs`. */
    story: string;
}

/**
 * What the scan writes to `a11y-summary.json`, and what an MR's scan is compared with. utilities/storybook-a11y,
 * which does the comparison, declares the same shape: it isn't published, so Storybook can't depend on it.
 */
export interface Summary {
    /** Commit the scan ran on, when it ran in CI. */
    commit: string | null;
    /** Entries scanned. */
    scanned: number;
    /** Every entry the scan tried, loaded or not, so an entry the MR deletes or renames isn't counted as fixed. */
    entries: string[];
    /** Entries that failed to load, so their violations are unknown. */
    notScanned: string[];
    /** Sorted by story, then rule, so two scans of the same code give the same file. */
    violations: SummaryViolation[];
}
