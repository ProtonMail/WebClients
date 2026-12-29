import type { ESTree } from '@oxlint/plugins';
import { defineRule } from '@oxlint/plugins';
import ignore from 'ignore';
import { extname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { allExtensions } from '../globs.ts';
import { readPaymentIds } from './payment-ids.ts';

const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const ignoredDirectories = [
    'node_modules',
    'dist',
    'coverage',
    'test',
    'tests',
    'testing',
    'test-utils',
    'testUtils',
    '__tests__',
    '__mocks__',
    '__fixtures__',
    'fixture',
    'fixtures',
    'mock',
    'mocks',
    'testdata',
];
const ignoredSuffixes = ['test', 'spec', 'unit', 'e2e', 'stories', 'mock', 'fixture', 'bench', 'browser'];

const paymentIdIgnorePatterns = [
    '**/.*/**',
    ...ignoredDirectories.map((directory) => `**/${directory}/**`),
    '**/*.d.ts',
    '**/*.d.mts',
    '**/*.d.cts',
    ...allExtensions.flatMap((extension) => [
        ...ignoredSuffixes.map((suffix) => `**/*.${suffix}${extension}`),
        `**/test${extension}`,
        `**/testing${extension}`,
    ]),
    'applications/storybook/**',
];

const ignoredFiles = ignore().add(paymentIdIgnorePatterns);

let paymentIds: ReturnType<typeof readPaymentIds> | undefined;

/**
 * Use enum members for payment plan and addon IDs in production code.
 *
 * @example
 * // ❌ Wrong - raw plan and addon IDs
 * const plan = 'mail2022';
 * const addon = '1member-drivebiz2024';
 * const planLabels = { mail2022: 'Mail Plus' };
 *
 * @example
 * import { ADDON_NAMES, PLANS } from '@proton/payments/core/constants';
 *
 * // ✅ Correct - enum members for values and computed keys
 * const plan = PLANS.MAIL;
 * const addon = ADDON_NAMES.MEMBER_DRIVE_BUSINESS;
 * const planLabels = { [PLANS.MAIL]: 'Mail Plus' };
 */
export default defineRule({
    meta: {
        type: 'problem',
        docs: { description: 'Require enum members for payment plan and addon IDs' },
        messages: { useEnum: 'Use {{reference}} for "{{id}}".' },
        schema: [],
    },
    create(context) {
        const file = relative(workspaceRoot, context.physicalFilename).split(sep).join('/');
        if (
            !(file.startsWith('applications/') || file.startsWith('packages/')) ||
            !allExtensions.includes(extname(file)) ||
            ignoredFiles.ignores(file)
        ) {
            return {};
        }

        const { referencesById, declarationsByFile } = (paymentIds ??= readPaymentIds(workspaceRoot));
        const enumNames = declarationsByFile.get(context.physicalFilename);
        const check = (node: ESTree.Node, id: unknown) => {
            if (typeof id !== 'string') {
                return;
            }

            const reference = referencesById.get(id);
            if (reference === undefined) {
                return;
            }

            if (
                enumNames &&
                (context.sourceCode.getAncestors(node) as ESTree.Node[]).some(
                    (ancestor) => ancestor.type === 'TSEnumDeclaration' && enumNames.has(ancestor.id.name)
                )
            ) {
                return;
            }

            context.report({ node, messageId: 'useEnum', data: { reference, id } });
        };

        return {
            Literal: (node) => check(node, node.value),
            TemplateLiteral: (node) => {
                if (node.expressions.length === 0) {
                    check(node, node.quasis[0].value.cooked);
                }
            },
            Property: (node) => {
                if (
                    node.parent.type === 'ObjectExpression' &&
                    !node.shorthand &&
                    !node.method &&
                    node.kind === 'init' &&
                    !node.computed &&
                    node.key.type === 'Identifier'
                ) {
                    check(node.key, node.key.name);
                }
            },
            TSPropertySignature: (node) => {
                if (!node.computed && node.key.type === 'Identifier') {
                    check(node.key, node.key.name);
                }
            },
        };
    },
});
