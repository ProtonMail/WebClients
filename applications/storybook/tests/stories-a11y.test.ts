import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { FINDINGS_ATTACHMENT, type Finding, type Impact } from './a11y-findings';
import { getStorybooIds } from './get-storybook-ids';
import { openStory } from './open-story';

// Same WCAG levels as the e2e accessibility checks in tests/a11y.helper.ts
const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const REPORTED_IMPACTS: string[] = ['serious', 'critical'] satisfies Impact[];
const MAX_TARGETS = 10;
// Demo pages of CSS classes, not components
const SKIPPED_PREFIXES = ['css-utilities-'];

const ids = getStorybooIds().filter((id) => !SKIPPED_PREFIXES.some((prefix) => id.startsWith(prefix)));

/**
 * Attaches the serious and critical axe violations of every entry, which the summary reporter collects into
 * a11y-summary.json, and fails the test when there are any, so the report lists them. Failing isn't a gate: CI compares
 * the summary with main's and only reports the new ones.
 */
test.describe('accessibility', () => {
    for (const id of ids) {
        test(id, async ({ page }, testInfo) => {
            await openStory(page, id);

            const { violations } = await new AxeBuilder({ page }).withTags(AXE_WCAG_TAGS).analyze();

            const findings = violations
                .filter((violation) => REPORTED_IMPACTS.includes(violation.impact ?? ''))
                .map((violation): Finding => ({
                    rule: violation.id,
                    impact: violation.impact as Impact,
                    help: violation.help,
                    helpUrl: violation.helpUrl,
                    elements: violation.nodes.length,
                    targets: violation.nodes
                        .slice(0, MAX_TARGETS)
                        .map((node) => node.target.map((part) => [part].flat().join(' >>> ')).join(' | ')),
                }))
                .sort((a, b) => a.rule.localeCompare(b.rule));

            for (const finding of findings) {
                testInfo.annotations.push({
                    type: `${finding.impact}: ${finding.rule}`,
                    description: `${finding.help} (${finding.elements} elements)`,
                });
            }

            await testInfo.attach(FINDINGS_ATTACHMENT, {
                body: JSON.stringify(findings, null, 4),
                contentType: 'application/json',
            });

            expect
                .soft(
                    findings.map(({ impact, rule, elements }) => `${impact}: ${rule} (${elements} elements)`),
                    'Serious or critical axe violations'
                )
                .toEqual([]);
        });
    }
});
