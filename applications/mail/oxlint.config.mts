import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { allGlobs } from '@proton/oxlint-config/globs';
import { react19Selectors } from '@proton/oxlint-config/react19';
import { refObjectNullSelectors } from '@proton/oxlint-config/refObjectNull';
import { createRestrictedImportRule } from '@proton/oxlint-config/restrictedImports';

/**
 * Tests must not wait in real time: a `wait(2000)` costs two seconds on every run, for every engineer and CI job.
 * Use fake timers (`vi.useFakeTimers({ shouldAdvanceTime: true })` and `vi.advanceTimersByTimeAsync`), or `waitFor` on the expected outcome.
 */
const noRealTimeWaitInTests = [
    {
        selector: "CallExpression[callee.name='wait']:not([arguments.0.value=0])",
        message:
            'Do not wait in real time in tests. Use fake timers (vi.advanceTimersByTimeAsync) or waitFor on the expected outcome.',
    },
    {
        selector:
            "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout'][arguments.length>1]:not([arguments.1.value=0])",
        message:
            'Do not wait in real time in tests. Use fake timers (vi.advanceTimersByTimeAsync) or waitFor on the expected outcome.',
    },
];

const noEnumDestructuring = {
    selector: "VariableDeclarator[id.type='ObjectPattern'][init.name=/^[A-Z_]+$/]",
    message:
        'Destructuring of enum-like constants is not allowed. Use CONSTANT.PROPERTY instead to maintain code readability.',
};

export default createOxlintConfig({
    restrictedImports: {
        rollout: ['deprecated-alert'],
        paths: [
            {
                name: '@proton/mail/store/counts/conversationCountsSlice',
                importNames: ['useConversationCounts'],
                message:
                    'To get location count, use useMailboxCounter from hooks/mailboxCounter/useMailboxCounter instead.',
            },
            {
                name: '@proton/mail/store/counts/messageCountsSlice',
                importNames: ['useMessageCounts'],
                message:
                    'To get location count, use useMailboxCounter from hooks/mailboxCounter/useMailboxCounter instead.',
            },
        ],
    },
    overrides: [
        {
            files: allGlobs,
            rules: {
                'no-console': 'off',
                'no-nested-ternary': 'off',
                'typescript/no-misused-promises': 'off',
                'react/exhaustive-deps': 'error',
                'proton/restricted-syntax': [
                    'error',
                    ...react19Selectors,
                    ...refObjectNullSelectors,
                    noEnumDestructuring,
                ],
            },
        },
        {
            files: ['src/app/lumo/**/*.ts', 'src/app/lumo/**/*.tsx'],
            excludeFiles: [
                'src/app/lumo/helpers/references.ts',
                'src/app/lumo/**/*.test.ts',
                'src/app/lumo/**/*.test.tsx',
            ],
            rules: {
                'proton/restricted-syntax': [
                    'error',
                    ...react19Selectors,
                    ...refObjectNullSelectors,
                    noEnumDestructuring,
                    {
                        selector: "CallExpression[callee.property.name='referenceFor'][arguments.0.value='email']",
                        message:
                            'Mint email references with emailReferenceFor, messageReferenceFor or conversationReferenceFor, so a conversation id is fetched from the right endpoint once it leaves every store.',
                    },
                ],
            },
        },
        {
            files: [
                'src/**/*.test.ts',
                'src/**/*.test.tsx',
                'src/app/helpers/tests/**/*.ts',
                'src/app/helpers/tests/**/*.tsx',
            ],
            rules: {
                'proton/restricted-syntax': [
                    'error',
                    ...react19Selectors,
                    ...refObjectNullSelectors,
                    noEnumDestructuring,
                    ...noRealTimeWaitInTests,
                ],
            },
        },
        {
            /**
             * Test state factories must stay import-light. Importing `rootReducer` as a value pulls in every slice of the application.
             * On a single test the imported modules went from 181 to 2449, and the time went from 0.33s to 0.92s when root reducer is loaded.
             */
            files: ['src/app/store/tests/**/*.ts'],
            rules: {
                'proton/restricted-imports': createRestrictedImportRule({
                    rollout: ['deprecated-alert'],
                    patterns: [
                        {
                            group: ['**/rootReducer', '**/store/store', '**/hooks'],
                            allowTypeImports: true,
                            message:
                                'Test state factories may only import types from the store. Build the slice from its own factory or initial state instead.',
                        },
                    ],
                }),
            },
        },
    ],
});
