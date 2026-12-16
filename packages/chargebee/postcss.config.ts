const purgeCSSPlugin = require('@fullhuman/postcss-purgecss');

const config = {
    plugins: [
        purgeCSSPlugin({
            content: ['./**/*.html'],
            // `cb-input-label` is only added at runtime, by `renderExpandedLabels`, so no template contains it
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

module.exports = config;
