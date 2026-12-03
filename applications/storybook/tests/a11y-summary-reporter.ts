import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { writeFileSync } from 'node:fs';

import { FINDINGS_ATTACHMENT, type Finding, SUMMARY_PATH, type Summary } from './a11y-findings';

/** Collects the findings the accessibility scan attaches to each test into a11y-summary.json. */
export default class A11ySummaryReporter implements Reporter {
    /** Findings of each entry's last scanned attempt, keyed by entry id, or null when no attempt could load it. */
    private results = new Map<string, Finding[] | null>();

    onTestEnd(test: TestCase, result: TestResult) {
        if (test.parent.project()?.name !== 'a11y') {
            return;
        }
        const attachment = result.attachments.find(({ name }) => name === FINDINGS_ATTACHMENT);
        // A test with violations fails too, but it has its findings: only a missing attachment means it didn't load
        const findings: Finding[] | null = attachment?.body ? JSON.parse(attachment.body.toString()) : null;
        if (findings || !this.results.has(test.title)) {
            this.results.set(test.title, findings);
        }
    }

    onEnd() {
        if (this.results.size === 0) {
            return;
        }
        const stories = [...this.results.keys()].sort((a, b) => a.localeCompare(b));
        const summary: Summary = {
            commit: process.env.CI_COMMIT_SHA ?? null,
            scanned: stories.filter((story) => this.results.get(story)).length,
            entries: stories,
            notScanned: stories.filter((story) => !this.results.get(story)),
            violations: stories.flatMap((story) =>
                (this.results.get(story) ?? []).map((finding) => ({ story, ...finding }))
            ),
        };
        writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 4)}\n`);
    }
}
