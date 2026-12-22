import type { ScamCheckReason, ScamCheckResult } from './scamCheckTypes';
import {
    MAX_SCAM_CHECK_REASONS,
    MIN_NOT_SURE_REASONS,
    MIN_SCAM_CHECK_REASONS,
    ScamCheckReplyError,
    ScamCheckVerdict,
} from './scamCheckTypes';

const FENCED_BLOCK = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

const VERDICTS = new Set<string>(Object.values(ScamCheckVerdict));

const isRecord = (value: unknown): value is Record<string, unknown> => {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const isVerdict = (value: unknown): value is ScamCheckVerdict => {
    return typeof value === 'string' && VERDICTS.has(value);
};

const isReason = (value: unknown): value is ScamCheckReason => {
    return isRecord(value) && typeof value.reason === 'string' && typeof value.quote === 'string';
};

const getMinReasons = (verdict: ScamCheckVerdict): number => {
    return verdict === ScamCheckVerdict.NOT_SURE ? MIN_NOT_SURE_REASONS : MIN_SCAM_CHECK_REASONS;
};

const parseJson = (text: string): unknown => {
    const trimmed = text.trim();
    const json = FENCED_BLOCK.exec(trimmed)?.[1] ?? trimmed;
    try {
        return JSON.parse(json);
    } catch {
        throw new ScamCheckReplyError('The scam check reply is not valid JSON');
    }
};

export const parseScamCheckReply = (text: string): ScamCheckResult => {
    const reply = parseJson(text);
    if (!isRecord(reply)) {
        throw new ScamCheckReplyError('The scam check reply is not a JSON object');
    }
    if (!isVerdict(reply.verdict)) {
        throw new ScamCheckReplyError('The scam check reply has an unknown verdict');
    }
    if (
        !Array.isArray(reply.reasons) ||
        reply.reasons.length < getMinReasons(reply.verdict) ||
        !reply.reasons.every(isReason)
    ) {
        throw new ScamCheckReplyError('The scam check reply has no valid reasons');
    }
    if (typeof reply.injection_attempt !== 'boolean') {
        throw new ScamCheckReplyError('The scam check reply has no injection flag');
    }

    return {
        verdict: reply.verdict,
        reasons: reply.reasons.slice(0, MAX_SCAM_CHECK_REASONS).map(({ reason, quote }: ScamCheckReason) => {
            return { reason, quote };
        }),
        injectionAttempt: reply.injection_attempt,
    };
};
