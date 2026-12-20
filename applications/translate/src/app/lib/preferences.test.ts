import { getDefaultPreferences, parsePreferences } from './preferences';

describe('parsePreferences', () => {
    it('returns defaults for missing or malformed data', () => {
        expect(parsePreferences(undefined)).toEqual(getDefaultPreferences());
        expect(parsePreferences('nope')).toEqual(getDefaultPreferences());
    });

    it('keeps valid fields and replaces invalid ones', () => {
        const parsed = parsePreferences({
            source: 'xx',
            target: 'ja',
            style: { formality: 'formal', tone: 'friendly' },
        });

        expect(parsed.source).toBe(getDefaultPreferences().source);
        expect(parsed.target).toBe('ja');
        expect(parsed.style.formality).toBe('formal');
        expect(parsed.style).toEqual({
            type: 'natural',
            formality: 'formal',
            speaker: 'unknown',
            addressee: 'unknown',
        });
    });

    it('keeps the saved style options, and never restores a gender', () => {
        const style = { type: 'literal', formality: 'informal', speaker: 'feminine', addressee: 'neutral' };
        expect(parsePreferences({ style }).style).toEqual({
            type: 'literal',
            formality: 'informal',
            speaker: 'unknown',
            addressee: 'unknown',
        });
    });

    it('keeps a careful translation of documents only when it was chosen', () => {
        expect(parsePreferences({ isCareful: true }).isCareful).toBe(true);
        expect(parsePreferences({ isCareful: 'yes' }).isCareful).toBe(false);
        expect(parsePreferences({}).isCareful).toBe(false);
    });

    it('keeps a custom language, and drops one that is not in its cleaned form', () => {
        expect(parsePreferences({ source: 'custom:Old English', target: 'custom:Swiss German' })).toMatchObject({
            source: 'custom:Old English',
            target: 'custom:Swiss German',
        });
        expect(parsePreferences({ target: 'custom:' }).target).toBe(getDefaultPreferences().target);
        expect(parsePreferences({ target: 'custom:Line\nbreak' }).target).toBe(getDefaultPreferences().target);
    });

    it('never restores the same language on both sides', () => {
        expect(parsePreferences({ source: 'fr', target: 'fr' })).toMatchObject({ source: 'auto', target: 'fr' });
        expect(parsePreferences({ source: 'custom:French', target: 'fr' })).toMatchObject({
            source: 'auto',
            target: 'fr',
        });
    });

    it('falls back to the default formality for unknown values', () => {
        expect(parsePreferences({ style: { formality: 'shouty' } }).style.formality).toBe('standard');
    });

    it('never restores a context hint', () => {
        expect(parsePreferences({ style: { context: 'private' } }).style).not.toHaveProperty('context');
    });
});
