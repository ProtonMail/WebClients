import { parseTranslationOutput } from './parseTranslationOutput';
import vectors from './translationSpec.vectors.json';

describe('parseTranslationOutput', () => {
    it.each(vectors.outputs)('matches the shared vector: $name', ({ raw, expectsDetectedLanguage, ...expected }) => {
        const { translation, detectedLanguage } = parseTranslationOutput(raw, expectsDetectedLanguage);

        expect({ translation, detectedLanguage: detectedLanguage ?? null }).toEqual({
            translation: expected.translation,
            detectedLanguage: expected.detectedLanguage,
        });
    });

    it('returns the output unchanged when no language line is expected', () => {
        expect(parseTranslationOutput('Hallo Welt', false)).toEqual({ translation: 'Hallo Welt', isPending: false });
    });

    it('splits the detected language line from the translation', () => {
        expect(parseTranslationOutput('<<lang:fr>>\nHello world', true)).toEqual({
            translation: 'Hello world',
            detectedLanguage: 'fr',
            isPending: false,
        });
    });

    it('waits while the language line is still streaming', () => {
        expect(parseTranslationOutput('<<la', true).isPending).toBe(true);
        expect(parseTranslationOutput('<<lang:pt-', true).isPending).toBe(true);
    });

    it('maps region and case variants to an offered language', () => {
        expect(parseTranslationOutput('<<lang:PT_br>>\nOlá', true).detectedLanguage).toBe('pt-BR');
        expect(parseTranslationOutput('<<lang:de-AT>>\nServus', true).detectedLanguage).toBe('de');
    });

    it('shows everything when the model skips the language line', () => {
        expect(parseTranslationOutput('Hello world', true)).toEqual({ translation: 'Hello world', isPending: false });
    });
});
