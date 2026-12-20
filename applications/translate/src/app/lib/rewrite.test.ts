import {
    MAX_PASSAGE_LENGTH,
    applyRewrite,
    buildRewritePrompt,
    buildSuggestionsPrompt,
    cleanInstruction,
    getRewriteWindow,
    isRewriteCandidate,
    parseSuggestions,
} from './rewrite';

const sourceText = 'I am happy to see you.\nAre you ready?';
const translation = 'Je suis content de vous voir.\nÊtes-vous prêt ?';
const start = translation.indexOf('content');
const selection = { start, end: start + 'content'.length };
const request = { sourceText, translation, selection, source: 'en', target: 'fr' } as const;

describe('getRewriteWindow', () => {
    it('takes the sentence the selection is in', () => {
        const window = getRewriteWindow(translation, selection, 'fr');
        expect(translation.slice(window.start, window.end)).toBe('Je suis content de vous voir.');

        const twoSentences = 'Je suis content. Es-tu prêt ? Allons-y.';
        const at = twoSentences.indexOf('prêt');
        const second = getRewriteWindow(twoSentences, { start: at, end: at + 4 }, 'fr');
        expect(twoSentences.slice(second.start, second.end).trim()).toBe('Es-tu prêt ?');
    });

    it('takes every sentence and paragraph a selection runs over', () => {
        expect(getRewriteWindow(translation, { start: 3, end: translation.length - 2 }, 'fr')).toEqual({
            start: 0,
            end: translation.length,
        });
    });

    it('takes the text around the selection, cut at spaces, in a long sentence', () => {
        const long = `${'mot '.repeat(600)}content${' mot'.repeat(600)}`;
        const at = long.indexOf('content');
        const window = getRewriteWindow(long, { start: at, end: at + 7 }, 'fr');
        const passage = long.slice(window.start, window.end);

        expect(passage.length).toBeLessThan(MAX_PASSAGE_LENGTH);
        expect(passage).toMatch(/^mot .*content.* mot$/);
        expect(window.start).toBeGreaterThan(0);
        expect(window.end).toBeLessThan(long.length);
    });
});

describe('buildRewritePrompt', () => {
    it('marks the selection in its passage and fences the request', () => {
        const { content, window } = buildRewritePrompt(request, '  make it\nfeminine ');

        expect(content).toContain('translated from English into French');
        expect(content).toMatch(/<<<SOURCE_(\w+)\nI am happy to see you\.\nAre you ready\?\nSOURCE_\1>>>/);
        expect(content).toMatch(
            /<<<PASSAGE_(\w+)\nJe suis <<<SELECTED_(\w+)contentSELECTED_\2>>> de vous voir\.\nPASSAGE_\1>>>/
        );
        expect(content).toMatch(/<<<REQUEST_(\w+)\nmake it feminine\nREQUEST_\1>>>$/);
        expect(window).toEqual({ start: 0, end: translation.indexOf('\n') });
    });
});

describe('applyRewrite', () => {
    const window = getRewriteWindow(translation, selection);
    const answer = (fields: Record<string, unknown>) => `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``;

    it('puts the rewritten passage back in the translation', () => {
        const raw = answer({ selected: 'contente', passage: ' Je suis contente de vous voir.\n' });
        expect(applyRewrite(translation, window, selection, raw)).toBe(
            'Je suis contente de vous voir.\nÊtes-vous prêt ?'
        );
    });

    it('uses the new wording alone when the passage is missing, or is only that wording again', () => {
        const expected = 'Je suis contente de vous voir.\nÊtes-vous prêt ?';
        expect(applyRewrite(translation, window, selection, answer({ selected: 'contente' }))).toBe(expected);
        expect(
            applyRewrite(translation, window, selection, answer({ selected: 'contente', passage: 'contente' }))
        ).toBe(expected);
    });

    it('takes a passage that is all of the selection as it is', () => {
        const all = { start: 0, end: 'Je suis content de vous voir.'.length };
        const raw = answer({ selected: 'Quel plaisir de vous voir !', passage: 'Quel plaisir de vous voir !' });
        expect(applyRewrite(translation, window, all, raw)).toBe('Quel plaisir de vous voir !\nÊtes-vous prêt ?');
    });

    it('removes markers the model repeated', () => {
        const { markers } = buildRewritePrompt(request, 'feminine');
        const raw = answer({ passage: `Je suis ${markers[0]}contente${markers[1]} de vous voir.` });
        expect(applyRewrite(translation, window, selection, raw, markers)).toBe(
            'Je suis contente de vous voir.\nÊtes-vous prêt ?'
        );
    });

    it('keeps the spaces around a passage', () => {
        const raw = answer({ passage: 'Bonsoir' });
        expect(applyRewrite('  Bonjour  \nSalut', { start: 0, end: 11 }, { start: 2, end: 9 }, raw)).toBe(
            '  Bonsoir  \nSalut'
        );
    });

    it('refuses an answer that is not the object asked for, is empty, or is far longer than the passage', () => {
        expect(applyRewrite(translation, window, selection, 'Je suis contente de vous voir.')).toBeUndefined();
        expect(applyRewrite(translation, window, selection, answer({ passage: '  ' }))).toBeUndefined();
        expect(applyRewrite(translation, window, selection, answer({ passage: 'x'.repeat(1000) }))).toBeUndefined();
    });
});

describe('suggestions', () => {
    it('asks for suggestions in the reader language, with the selection marked', () => {
        const prompt = buildSuggestionsPrompt(request, 'en');
        expect(prompt).toContain('Write each suggestion in English');
        expect(prompt).toMatch(/Je suis <<<SELECTED_(\w+)contentSELECTED_\1>>> de vous voir\./);
    });

    it('reads up to four short suggestions, without repeats', () => {
        const raw =
            '```json\n["Make it feminine", "More formal", "Make it feminine", 3, "", "Shorter", "Simpler", "Fifth"]\n```';
        expect(parseSuggestions(raw)).toEqual(['Make it feminine', 'More formal', 'Shorter', 'Simpler']);
    });

    it('returns nothing for an answer that is not a list', () => {
        expect(parseSuggestions('Sorry.')).toEqual([]);
        expect(parseSuggestions('{"a": 1}')).toEqual([]);
        expect(parseSuggestions('[not json]')).toEqual([]);
    });
});

describe('selections and instructions', () => {
    it('accepts a selection with text, of any length', () => {
        expect(isRewriteCandidate('content')).toBe(true);
        expect(isRewriteCandidate('  \n')).toBe(false);
        expect(isRewriteCandidate('mot '.repeat(5_000))).toBe(true);
    });

    it('sends a long selection whole, with a little of the text around it', () => {
        const long = `Avant. ${'mot '.repeat(1_000)}fin. Après.`;
        const from = long.indexOf('mot');
        const to = long.indexOf('fin.') + 4;
        const window = getRewriteWindow(long, { start: from, end: to }, 'fr');
        expect(window.start).toBeLessThanOrEqual(from);
        expect(window.end).toBeGreaterThanOrEqual(to);
    });

    it('keeps an instruction on one line', () => {
        expect(cleanInstruction(' more\n polite ')).toBe('more polite');
    });
});
