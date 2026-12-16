import purgeCSSPlugin from '@fullhuman/postcss-purgecss';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageFolder = path.dirname(fileURLToPath(import.meta.url));

const sourcesThatUseCssClasses = ['index.html', 'src/**/*.html', 'src/**/*.ts', 'lib/**/*.ts'].map((pattern) =>
    path.join(packageFolder, pattern)
);

export default {
    plugins: [
        purgeCSSPlugin({
            content: sourcesThatUseCssClasses,
            safelist: [
                'iframe',
                'card-input--one-line',
                'card-input--two-line',
                'card-input--expanded',
                'cb-input-label',
                'icon-error',
            ],
        }),
    ],
};
