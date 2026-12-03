import react from '@vitejs/plugin-react';
import path from 'path';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

// Node loads the ESM build of date-fns one file at a time (~380ms per test file for the barrel). Its CJS build
// is much cheaper to load and the library holds no state, so the two bare entries point at it. Deep imports
// (date-fns/locale/en-GB) stay untouched.
const dateFnsDir = path.dirname(require.resolve('date-fns/package.json'));

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    test: {
        setupFiles: './vitest.setup.ts',
        coverage: {
            reporter: ['text-summary', 'json', 'clover', 'html'],
        },
        // Fast by default: `*.test.tsx` renders, so it gets a DOM, while a `*.test.ts` runs in plain node (a DOM
        // costs about 150ms per file). A `.test.ts` that needs `window` or `document` fails with a ReferenceError:
        // rename it to `.test.tsx`.
        projects: [
            { extends: true, test: { name: 'dom', environment: 'happy-dom', include: ['**/*.test.tsx'] } },
            { extends: true, test: { name: 'node', environment: 'node', include: ['**/*.test.ts'] } },
        ],
    },
    resolve: {
        // Meet is on the `react19` catalog
        ...getReactTestResolve(__dirname),
        alias: [
            { find: 'proton-meet', replacement: path.resolve(__dirname, './src/app') },
            { find: /^date-fns$/, replacement: path.join(dateFnsDir, 'index.cjs') },
            { find: /^date-fns\/locale$/, replacement: path.join(dateFnsDir, 'locale.cjs') },
        ],
    },
});
