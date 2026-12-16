import { getIsTrialRefused } from './errors';

describe('getIsTrialRefused', () => {
    it('is true for the trial refusal of the subscription check', () => {
        const error = {
            status: 422,
            data: { Code: 800_007, Error: 'One or more plans you have selected are not eligible for trial' },
        };

        expect(getIsTrialRefused(error)).toBe(true);
    });

    it.each([
        { name: 'another unprocessable request', error: { status: 422, data: { Code: 2000 } } },
        { name: 'a server error', error: { status: 500, data: { Code: 2500 } } },
        { name: 'a network error', error: new Error('network down') },
        { name: 'nothing', error: undefined },
    ])('is false for $name', ({ error }) => {
        expect(getIsTrialRefused(error)).toBe(false);
    });
});
