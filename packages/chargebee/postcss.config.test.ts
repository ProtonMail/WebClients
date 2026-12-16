import postcss from 'postcss';

import config from './postcss.config';

async function purge(css: string) {
    const result = await postcss(config.plugins).process(css, { from: undefined });
    return result.css;
}

describe('postcss config', () => {
    it('keeps the rules of the classes that the scripts add at runtime', async () => {
        const css = await purge(`
.card-input--one-line.focus { color: red; }
.card-input--two-line #card-number.invalid { color: red; }
.cb-input-element .icon-error { color: red; }
`);

        expect(css).toContain('.card-input--one-line.focus { color: red; }');
        expect(css).toContain('.card-input--two-line #card-number.invalid { color: red; }');
        expect(css).toContain('.cb-input-element .icon-error { color: red; }');
    });

    it('removes the rules of classes that no source uses', async () => {
        const css = await purge('.class-used-by-no-source { color: red; }');

        expect(css.trim()).toBe('');
    });
});
