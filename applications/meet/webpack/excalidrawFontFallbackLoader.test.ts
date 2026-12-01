import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const excalidrawFontFallbackLoader: (source: string) => string = require('./excalidrawFontFallbackLoader.js');

const distDirectory = join(dirname(require.resolve('@excalidraw/excalidraw')), '..');

describe('excalidrawFontFallbackLoader', () => {
    const scripts = readdirSync(distDirectory, { recursive: true, encoding: 'utf8' })
        .filter((relativePath) => relativePath.endsWith('.js'))
        .map((relativePath) => join(distDirectory, relativePath))
        .map((path) => ({ path, source: readFileSync(path, 'utf8') }));
    const fontFaceScripts = scripts.filter(({ source }) => source.includes('ASSETS_FALLBACK_URL'));

    it('points the font fallback of the dev and prod builds of Excalidraw to the page origin', () => {
        expect(fontFaceScripts.map(({ path }) => path.split('/dist/')[1].split('/')[0])).toEqual(
            expect.arrayContaining(['dev', 'prod'])
        );
        fontFaceScripts.forEach(({ source }) => {
            expect(excalidrawFontFallbackLoader(source)).toMatch(
                /ASSETS_FALLBACK_URL", ?`\$\{window\.location\.origin\}\//
            );
        });
    });

    it('leaves no esm.sh address in any Excalidraw script', () => {
        const scriptsWithCdn = scripts
            .filter(({ source }) => excalidrawFontFallbackLoader(source).includes('esm.sh'))
            .map(({ path }) => path);

        expect(scriptsWithCdn).toEqual([]);
    });
});
