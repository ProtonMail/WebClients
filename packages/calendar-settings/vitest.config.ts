import react from '@vitejs/plugin-react';
import path from 'node:path';
import { mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
        alias: [
            {
                find: /^.*\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm)$/,
                // Absolute path: the alias also applies to packages that don't depend on @proton/components, like atoms
                replacement: path.resolve(__dirname, '../components/__mocks__/fileMock.js'),
            },
        ],
    },
    test: {
        environment: 'jsdom',
        clearMocks: true,
        setupFiles: ['./vitest.setup.ts'],
        server: {
            deps: {
                inline: [/msw/, /@mswjs/, /until-async/, '@protontech/crypto', '@scure/base'],
            },
        },
        coverage: {
            include: ['**/*.{ts,tsx}'],
            exclude: ['**/*.d.ts', '**/*.test.ts', '**/*.test.tsx'],
        },
    },
});
