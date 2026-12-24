import { render, screen } from '@testing-library/react';

import ScamCheckResults from './ScamCheckResults';
import type { ScamCheckResult } from './scamCheckTypes';
import { ScamCheckVerdict } from './scamCheckTypes';

const buildResult = (verdict: ScamCheckVerdict): ScamCheckResult => {
    const reasons = [
        { reason: 'The sender is unknown.', quote: '' },
        { reason: 'The email asks you to act fast.', quote: 'Act now' },
    ];
    return {
        verdict,
        reasons: verdict === ScamCheckVerdict.NOT_SURE ? reasons.slice(0, 1) : reasons,
        injectionAttempt: false,
    };
};

describe('ScamCheckResults', () => {
    it.each([
        [ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS, 'How to spot a phishing email', /\/blog\/what-is-phishing$/],
        [
            ScamCheckVerdict.LIKELY_SCAM,
            'How to protect yourself from phishing scams',
            /\/blog\/can-phishing-attacks-fool-you$/,
        ],
        [ScamCheckVerdict.BE_CAREFUL, 'How to check whether an email address is legit', /\/blog\/email-verification$/],
        [ScamCheckVerdict.NOT_SURE, 'How to check for phishing in three steps', /\/blog\/what-is-phishing$/],
        [ScamCheckVerdict.NO_CLEAR_SIGNS, 'Phishing signs to look out for', /\/blog\/phishing-attacks$/],
    ])('links the %s verdict to its guide in a new tab', (verdict, text, path) => {
        render(<ScamCheckResults result={buildResult(verdict)} />);

        const link = screen.getByRole('link');
        expect(link).toHaveAccessibleName(text);
        expect(link).toHaveAttribute('href', expect.stringMatching(path));
        expect(link).toHaveAttribute('target', '_blank');
    });
});
