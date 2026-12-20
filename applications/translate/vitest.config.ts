import react from '@vitejs/plugin-react';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
        // Translate is on the `react19` catalog
        ...getReactTestResolve(__dirname),
        alias: [
            {
                find: /^.*\.(jpg|jpeg|png|gif|svg|woff|woff2)$/,
                replacement: '@proton/components/__mocks__/fileMock.js',
            },
        ],
    },
    test: {
        environment: 'happy-dom',
    },
});
