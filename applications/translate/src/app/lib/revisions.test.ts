import { applyDocumentComments, groupForComments } from './revisions';

const originals = ['Die Bibliothek öffnet um neun.', 'Sie schließt um sechs.', 'Der Leseraum ist ruhig.'];
const translations = ['The library opens at nine.', 'It closes at six.', 'The reading room is quiet.'];

describe('revisions', () => {
    it('sends only the parts with a comment, unless a comment is about the whole document', () => {
        expect(
            groupForComments({ originals, translations, parts: { 2: 'calm', 0: 'opens its doors' }, document: [] })
        ).toEqual([[0, 2]]);
        expect(groupForComments({ originals, translations, parts: { 1: ' ' }, document: [] })).toEqual([]);
        expect(groupForComments({ originals, translations, parts: {}, document: ['British spelling'] })).toEqual([
            [0, 1, 2],
        ]);
    });

    it('splits a long document into requests of a few parts', () => {
        const long = Array.from({ length: 10 }, () => 'x'.repeat(800));
        const groups = groupForComments({ originals: long, translations: long, parts: {}, document: ['shorter'] });
        // Two parts of 1,600 characters with their translations fit in a request.
        expect(groups.length).toBe(5);
        expect(groups.flat()).toEqual(long.map((_, index) => index));
    });

    it('applies the comments and tells the changes by position', async () => {
        const apply = vi.fn(async () => ({ '2': 'The reading room is calm.' }));
        const onChanges = vi.fn();
        const changed = await applyDocumentComments(
            { originals, translations, parts: { 2: 'calm, not quiet' }, document: [] },
            apply,
            { onChanges }
        );
        expect(changed).toBe(1);
        expect(onChanges).toHaveBeenCalledWith({ 2: 'The reading room is calm.' });
        expect(apply).toHaveBeenCalledWith(
            [{ id: '2', original: originals[2], translation: translations[2], comment: 'calm, not quiet' }],
            [],
            // A part alone is read with what is around it.
            { before: `${originals[0]}\n${originals[1]}`, after: '' }
        );
    });

    it('sends the comments on the whole document with every part, and reads scattered parts on their own', async () => {
        const apply = vi.fn(async () => ({}));
        await applyDocumentComments(
            { originals, translations, parts: { 0: 'opens its doors' }, document: ['British spelling'] },
            apply,
            { onChanges: vi.fn() }
        );
        expect(apply).toHaveBeenCalledWith(
            expect.arrayContaining([expect.objectContaining({ id: '0', comment: 'opens its doors' })]),
            ['British spelling'],
            { before: '', after: '' }
        );
        apply.mockClear();
        await applyDocumentComments({ originals, translations, parts: { 0: 'a', 2: 'b' }, document: [] }, apply, {
            onChanges: vi.fn(),
        });
        expect(apply).toHaveBeenCalledWith(expect.any(Array), [], undefined);
    });
});
