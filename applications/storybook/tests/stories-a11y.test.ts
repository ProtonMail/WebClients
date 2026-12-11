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
// Skipped: still in the summary, so MRs are told when they add some, but no page fails on them
const NON_FAILING_RULES = ['color-contrast'];
// Storybook's own preview box around each example on a docs page. It scrolls when a chart is briefly wider than it
// while the page lays out, so axe flags it as a scrollable region without keyboard access in some runs and not others.
const isStorybookPreviewBox = (rule: string, html: string) =>
    rule === 'scrollable-region-focusable' && /^<[^>]*\sclass="(?:[^"]*\s)?docs-story[\s"]/.test(html);

const ids = getStorybooIds().filter((id) => !SKIPPED_PREFIXES.some((prefix) => id.startsWith(prefix)));

/**
 * Attaches the serious and critical axe violations of every entry, which the summary reporter collects into
 * a11y-summary.json, and fails the test when there are any outside NON_FAILING_RULES, so the report lists them. Failing
 * isn't a gate: CI compares the summary with main's and only reports the new ones.
 */
test.describe('accessibility', () => {
    for (const id of ids) {
        test(id, async ({ page }, testInfo) => {
            await openStory(page, id);

            const { violations } = await new AxeBuilder({ page }).withTags(AXE_WCAG_TAGS).analyze();

            const findings = violations
                .filter((violation) => REPORTED_IMPACTS.includes(violation.impact ?? ''))
                .map((violation) => ({
                    ...violation,
                    nodes: violation.nodes.filter(({ html }) => !isStorybookPreviewBox(violation.id, html)),
                }))
                .filter(({ nodes }) => nodes.length > 0)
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
                    findings
                        .filter(({ rule }) => !NON_FAILING_RULES.includes(rule))
                        .map(({ impact, rule, elements }) => `${impact}: ${rule} (${elements} elements)`),
                    'Serious or critical axe violations'
                )
                .toEqual([]);
        });
    }
});
