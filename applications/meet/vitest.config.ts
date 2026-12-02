import react from '@vitejs/plugin-react';
import path from 'path';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    test: {
        setupFiles: './vitest.setup.ts',
        coverage: {
            reporter: ['text-summary', 'json', 'clover', 'html'],
        },
    },
    resolve: {
        // Meet is on the `react19` catalog
        ...getReactTestResolve(__dirname),
        alias: {
            'proton-meet': path.resolve(__dirname, './src/app'),
        },
    },
});
