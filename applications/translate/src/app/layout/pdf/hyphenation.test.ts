// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import type { Hyphenate } from './hyphenation';
import { loadHyphenate } from './hyphenation';

const { resolve } = createRequire(import.meta.url);
const load = async (url: URL) =>
    new Uint8Array(await readFile(resolve(`hyphenopoly/patterns/${url.pathname.split('/').pop()}`)));

describe('loadHyphenate', () => {
    let hyphenate: Hyphenate;

    beforeAll(async () => {
        hyphenate = (await loadHyphenate('de', load))!;
    });

    it('divides words between syllables, with the signs around them', () => {
        expect(hyphenate('(Überprüfung),')).toEqual(['(Über', 'prü', 'fung),']);
    });

    it('keeps short words, abbreviations and everything else whole', () => {
        for (const word of ['Größe', 'HTML', 'PDFs', 'x86-64', 'user@example.com', '']) {
            expect(hyphenate(word)).toEqual([word]);
        }
    });

    it('knows regional variants, and languages without patterns', async () => {
        expect((await loadHyphenate('pt-BR', load))?.('configuração')).toEqual(['con', 'fi', 'gu', 'ra', 'ção']);
        expect(await loadHyphenate('cs', load)).toBeUndefined();
        expect(await loadHyphenate('custom:Swiss German', load)).toBeUndefined();
    });
});
