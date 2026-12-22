import { findRecurringPhrases, pickTerms } from './terms';

describe('findRecurringPhrases', () => {
    const texts = [
        'The Harbor shuttle leaves the north pier every hour.',
        'We rode the Harbor shuttle twice, with tickets from the ticket office.',
        'The ticket office sells every pass. Mira checked the QRX codes.',
        'Each QRX code is scanned by Mira before the ticket office opens.',
        'This is the end of the report, and of the trip.',
    ];

    it('finds the phrases and names that come back in several paragraphs', () => {
        const phrases = findRecurringPhrases(texts);
        expect(phrases).toEqual(expect.arrayContaining(['Harbor shuttle', 'ticket office', 'QRX', 'Mira']));
    });

    it('leaves out small words, phrases found once, and parts of longer phrases', () => {
        const phrases = findRecurringPhrases(texts).map((phrase) => phrase.toLowerCase());
        expect(phrases).not.toContain('the');
        expect(phrases).not.toContain('of the');
        expect(phrases).not.toContain('end of the report');
        // Only ever part of "Harbor shuttle"
        expect(phrases).not.toContain('harbor');
    });
});

describe('pickTerms', () => {
    it('keeps the entries whose terms are in the texts, whatever their capitals', () => {
        const terms = { 'Harbor shuttle': 'navette du port', 'ticket office': 'guichet' };
        expect(pickTerms(terms, ['How the harbor shuttle works'])).toEqual({ 'Harbor shuttle': 'navette du port' });
    });
});

describe('findRecurringPhrases at the size of a long document', () => {
    it('takes seconds at most, not minutes', () => {
        // About 1 MB of paragraphs that repeat phrases of names, as a long report does
        const names = Array.from(
            { length: 4000 },
            (_, index) => `Station${index} Line${index % 37} Depot${index % 11}`
        );
        const texts = Array.from(
            { length: 20_000 },
            (_, index) =>
                `The ${names[index % names.length]} and ${names[(index * 7) % names.length]} serve ${names[(index * 13) % names.length]} daily.`
        );
        // Still timed: it is linear by construction, with no cap or step to count. It takes about 0.5 s.
        const started = performance.now();
        findRecurringPhrases(texts);
        expect(performance.now() - started).toBeLessThan(5000);
    });
});
