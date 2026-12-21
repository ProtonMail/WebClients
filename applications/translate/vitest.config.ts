import react from '@vitejs/plugin-react';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

/**
 * Lumo's plan cards draw their bullets with lucide-react, which @proton/lumo-plans installs against React 18. Node
 * would load its CommonJS `node` export, and that React with it. Its ES build, inlined so vite resolves its imports,
 * gets the app's React through `getReactTestResolve`'s dedupe instead, as the build's alias does.
 */
const LUCIDE_ESM = join(
    realpathSync(join(__dirname, '../../packages/lumo-plans/node_modules/lucide-react')),
    'dist/esm/lucide-react.mjs'
);

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
        // Translate is on the `react19` catalog
        ...getReactTestResolve(__dirname),
        alias: [
            { find: /^lucide-react$/, replacement: LUCIDE_ESM },
            {
                find: /^.*\.(jpg|jpeg|png|gif|svg|woff|woff2)$/,
                replacement: '@proton/components/__mocks__/fileMock.js',
            },
        ],
    },
    test: {
        environment: 'happy-dom',
        server: {
            deps: {
                // See LUCIDE_ESM.
                inline: [/lucide-react/],
            },
        },
    },
});
