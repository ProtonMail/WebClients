import { parseScamCheckReply } from './scamCheckReply';
import { ScamCheckReplyError, ScamCheckVerdict } from './scamCheckTypes';

const REPLY = {
    verdict: ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS,
    reasons: [
        { reason: 'The link goes to a different site than it says.', quote: 'Sign in to Acme' },
        { reason: 'It asks you to act fast.', quote: 'within 24 hours' },
    ],
    injection_attempt: true,
};

const RESULT = {
    verdict: ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS,
    reasons: REPLY.reasons,
    injectionAttempt: true,
};

describe('parseScamCheckReply', () => {
    it('reads a JSON reply', () => {
        expect(parseScamCheckReply(JSON.stringify(REPLY))).toEqual(RESULT);
    });

    it('reads JSON wrapped in a fenced code block', () => {
        expect(parseScamCheckReply(`\`\`\`json\n${JSON.stringify(REPLY, null, 2)}\n\`\`\`\n`)).toEqual(RESULT);
    });

    it('keeps at most three reasons', () => {
        const reasons = [...REPLY.reasons, ...REPLY.reasons];

        expect(parseScamCheckReply(JSON.stringify({ ...REPLY, reasons })).reasons).toEqual(reasons.slice(0, 3));
    });

    it('keeps only the reason and quote of each reason', () => {
        const reasons = REPLY.reasons.map((reason) => {
            return { ...reason, url: 'https://evil.example/' };
        });

        expect(parseScamCheckReply(JSON.stringify({ ...REPLY, reasons })).reasons).toEqual(REPLY.reasons);
    });

    it('reads a not sure reply with one reason and an empty quote', () => {
        const reasons = [{ reason: 'The email has no content to check.', quote: '' }];

        expect(parseScamCheckReply(JSON.stringify({ ...REPLY, verdict: ScamCheckVerdict.NOT_SURE, reasons }))).toEqual({
            ...RESULT,
            verdict: ScamCheckVerdict.NOT_SURE,
            reasons,
        });
    });

    it.each(
        Object.values(ScamCheckVerdict).filter((verdict) => {
            return verdict !== ScamCheckVerdict.NOT_SURE;
        })
    )('rejects a single reason with the %s verdict', (verdict) => {
        const text = JSON.stringify({ ...REPLY, verdict, reasons: REPLY.reasons.slice(0, 1) });

        expect(() => {
            return parseScamCheckReply(text);
        }).toThrow(ScamCheckReplyError);
    });

    it.each([
        ['text that is not JSON', 'This email looks like phishing.'],
        ['JSON cut off mid-stream', JSON.stringify(REPLY).slice(0, 40)],
        ['a JSON value that is not an object', '"likely_scam"'],
        ['a JSON null', 'null'],
        ['an unknown verdict', JSON.stringify({ ...REPLY, verdict: 'safe' })],
        ['missing reasons', JSON.stringify({ verdict: REPLY.verdict, injection_attempt: false })],
        ['an empty list of reasons', JSON.stringify({ ...REPLY, reasons: [] })],
        [
            'a not sure reply with no reasons',
            JSON.stringify({ ...REPLY, verdict: ScamCheckVerdict.NOT_SURE, reasons: [] }),
        ],
        [
            'a reason with no quote',
            JSON.stringify({ ...REPLY, reasons: [REPLY.reasons[0], { reason: 'It asks for money.' }] }),
        ],
        ['an injection flag that is not a boolean', JSON.stringify({ ...REPLY, injection_attempt: 'yes' })],
    ])('rejects %s', (_case, text) => {
        expect(() => {
            return parseScamCheckReply(text);
        }).toThrow(ScamCheckReplyError);
    });
});
