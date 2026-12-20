import { DEFAULT_STYLE } from './translationStyle';
import {
    MAX_ALTERNATIVES_LENGTH,
    applyPhraseChoices,
    buildVariationsPrompt,
    getSegments,
    parseVariations,
} from './variations';

const translation = 'Dia duit, a Mharc, conas atá tú?';

describe('buildVariationsPrompt', () => {
    it('fences both texts and asks for explanations in the user language', () => {
        const prompt = buildVariationsPrompt({
            sourceText: 'Hello Marc, how are you?',
            translation,
            source: 'en',
            target: 'ga',
            explainIn: 'en',
            style: DEFAULT_STYLE,
        });

        expect(prompt).toContain('translated from English into Irish');
        expect(prompt).toContain('Write the labels and the notes in English');
        expect(prompt).toMatch(/<<<SOURCE_(\w+)\nHello Marc, how are you\?\nSOURCE_\1>>>/);
        expect(prompt).toMatch(/<<<TRANSLATION_(\w+)\nDia duit, a Mharc, conas atá tú\?\nTRANSLATION_\1>>>$/);
    });
});

describe('alternatives', () => {
    const request = { sourceText: 'Hello', source: 'en', target: 'ga', explainIn: 'en' } as const;
    const longTranslation = `${'Dia duit. '.repeat(MAX_ALTERNATIVES_LENGTH / 10)}Slán.`;

    it('are asked for a short translation, in the style it was translated in', () => {
        const prompt = buildVariationsPrompt({
            ...request,
            translation,
            style: { ...DEFAULT_STYLE, formality: 'formal' },
        });

        expect(prompt).toContain('"alternatives": array of up to 3 other complete translations');
        expect(prompt).toMatch(/- For the alternatives: .*formal/i);
    });

    it('are not asked for a longer one, which only gets its phrases', () => {
        const prompt = buildVariationsPrompt({ ...request, translation: longTranslation, style: DEFAULT_STYLE });

        expect(prompt).not.toContain('"alternatives"');
        expect(prompt).not.toContain('For the alternatives');
        expect(prompt).toContain('"phrases": array');
    });

    it('are read without the translation itself or one said twice', () => {
        const raw = JSON.stringify({
            alternatives: [
                translation,
                'Haigh, a Mharc, conas atá tú?',
                ' Haigh, a Mharc, conas atá tú? ',
                42,
                'A',
                'B',
                'C',
            ],
            phrases: [],
        });

        expect(parseVariations(raw, translation)).toEqual({
            alternatives: ['Haigh, a Mharc, conas atá tú?', 'A', 'B'],
            phrases: [],
        });
    });

    it('are asked for as the translation alone, and fewer when there are no more good ones', () => {
        const prompt = buildVariationsPrompt({ ...request, translation, style: DEFAULT_STYLE });

        expect(prompt).toContain('- Each alternative is only the translation');
        expect(prompt).toContain('Give fewer alternatives, or none');
        expect(buildVariationsPrompt({ ...request, translation: longTranslation, style: DEFAULT_STYLE })).not.toContain(
            'Each alternative is only'
        );
    });

    it('are read without one the model explained itself in', () => {
        const raw = JSON.stringify({
            alternatives: [
                'Добрый день',
                'Приветствую вас',
                'Доброе здравствуйте (нейтральное приветствие в менее формальном стиле): Привет',
            ],
        });

        expect(parseVariations(raw, 'Здравствуйте')?.alternatives).toEqual(['Добрый день', 'Приветствую вас']);
        // A short translation can have a longer one beside it.
        expect(parseVariations(JSON.stringify({ alternatives: ['Good day to you'] }), 'Hi')?.alternatives).toEqual([
            'Good day to you',
        ]);
    });

    it('are ignored for a longer translation, even when the model answers with some', () => {
        const raw = JSON.stringify({
            alternatives: ['Something else'],
            phrases: [{ text: 'Slán', variants: [{ text: 'Slán go fóill' }] }],
        });

        expect(parseVariations(raw, longTranslation)?.alternatives).toEqual([]);
        expect(parseVariations(JSON.stringify({ alternatives: ['Something else'] }), longTranslation)).toBeUndefined();
    });
});

describe('parseVariations', () => {
    it('reads the phrases, in reading order', () => {
        const raw = JSON.stringify({
            phrases: [
                {
                    text: 'conas atá tú',
                    label: 'Wellbeing inquiry',
                    variants: [{ text: 'cén chaoi a bhfuil tú', note: 'Regional' }, { text: 'conas atá tú' }],
                },
                { text: 'Dia duit', label: 'Greeting formality', variants: [{ text: 'Haigh', note: 'Casual' }] },
            ],
        });

        const variations = parseVariations(`\`\`\`json\n${raw}\n\`\`\``, translation);

        expect(variations?.phrases.map((phrase) => phrase.text)).toEqual(['Dia duit', 'conas atá tú']);
        expect(variations?.phrases[0].variants.map((variant) => variant.text)).toEqual(['Dia duit', 'Haigh']);
        expect(variations?.phrases[1].variants.map((variant) => variant.text)).toEqual([
            'conas atá tú',
            'cén chaoi a bhfuil tú',
        ]);
    });

    it('drops phrases not in the translation, without other variants, or overlapping an earlier one', () => {
        const raw = JSON.stringify({
            phrases: [
                { text: 'not there', variants: [{ text: 'x' }] },
                { text: 'a Mharc', variants: [{ text: 'a Mharc' }] },
                { text: 'conas atá', variants: [{ text: 'cén chaoi a bhfuil' }] },
                { text: 'atá tú', variants: [{ text: 'a bhfuil tú' }] },
            ],
        });

        expect(parseVariations(raw, translation)?.phrases.map((phrase) => phrase.text)).toEqual(['conas atá']);
    });

    it('drops variants that repeat a word next to the phrase, which swapping in would duplicate', () => {
        const raw = JSON.stringify({
            phrases: [
                {
                    text: 'Hello',
                    variants: [{ text: 'Hi' }, { text: 'Dear Marc' }, { text: 'Hey there' }],
                },
            ],
        });

        expect(
            parseVariations(raw, 'Hello Marc, how are you?')?.phrases[0].variants.map((variant) => variant.text)
        ).toEqual(['Hello', 'Hi', 'Hey there']);
    });

    it('returns undefined for an answer that is not usable', () => {
        expect(parseVariations('Sorry, I cannot help.', translation)).toBeUndefined();
        expect(parseVariations('{"phrases": []}', translation)).toBeUndefined();
    });
});

describe('phrase choices', () => {
    const variations = parseVariations(
        JSON.stringify({
            phrases: [
                { text: 'Dia duit', variants: [{ text: 'Haigh' }] },
                { text: 'conas atá tú', variants: [{ text: 'cén chaoi a bhfuil tú' }] },
            ],
        }),
        translation
    )!;

    it('cuts the translation into text and phrases', () => {
        expect(getSegments(translation, variations.phrases)).toEqual([
            { phraseIndex: 0 },
            ', a Mharc, ',
            { phraseIndex: 1 },
            '?',
        ]);
    });

    it('replaces the chosen phrases and keeps the rest', () => {
        expect(applyPhraseChoices(translation, variations.phrases, {})).toBe(translation);
        expect(applyPhraseChoices(translation, variations.phrases, { 1: 'cén chaoi a bhfuil tú' })).toBe(
            'Dia duit, a Mharc, cén chaoi a bhfuil tú?'
        );
    });
});
