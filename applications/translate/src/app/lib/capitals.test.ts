import { repairCapitals } from './capitals';

describe('repairCapitals', () => {
    it('repairs words that turn into capitals on the way', () => {
        expect(repairCapitals('3.2.3 TubERÍAS y más', '3.2.3 Pipelines')).toBe('3.2.3 Tuberías y más');
    });

    it('leaves names and abbreviations alone', () => {
        const source = 'PostgreSQL on macOS, as HTML or PDFs';
        expect(repairCapitals('PostgreSQL unter macOS, als HTML oder PDFs', source)).toBe(
            'PostgreSQL unter macOS, als HTML oder PDFs'
        );
    });
});
