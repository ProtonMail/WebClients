import { QUESTIONS } from './questions';

describe('survey questions', () => {
    it('keeps the free text only when the chosen option asks for it', () => {
        expect(QUESTIONS.heardFrom.set(['ai_tools'], 'text')).toEqual({
            HeardFrom: 'ai_tools',
            HeardFromDetail: undefined,
        });
        expect(QUESTIONS.heardFrom.set(['other'], 'text')).toEqual({ HeardFrom: 'other', HeardFromDetail: 'text' });
    });

    it('ignores values that are not options of the question', () => {
        expect(QUESTIONS.plannedUse.get(QUESTIONS.plannedUse.set(['nope']))).toEqual({ values: [], detail: '' });
    });
});
