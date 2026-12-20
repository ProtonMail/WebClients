import react from '@vitejs/plugin-react';
import { mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
        alias: [
            {
                find: /^.*\.(jpg|jpeg|png|gif|webp|svg)$/,
                replacement: '@proton/components/__mocks__/fileMock.js',
            },
        ],
    },
    test: {
        setupFiles: './vitest.setup.ts',
        coverage: {
            include: ['**/*.{ts,tsx}'],
            exclude: ['*.config.ts', 'vitest.setup.ts', '**/*.test.{ts,tsx}'],
        },
    },
});
