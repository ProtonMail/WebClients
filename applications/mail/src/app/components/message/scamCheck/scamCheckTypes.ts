import type { VisibleLink } from '../../../lumo/helpers/visibleText';

export enum ScamCheckVerdict {
    NO_CLEAR_SIGNS = 'no_clear_signs',
    BE_CAREFUL = 'be_careful',
    LIKELY_SCAM = 'likely_scam',
    LIKELY_PHISHING_OR_MALICIOUS = 'likely_phishing_or_malicious',
    NOT_SURE = 'not_sure',
}

export enum ScamCheckScreen {
    INTRO = 'intro',
    CHECKING = 'checking',
    RESULTS = 'results',
    ERROR = 'error',
}

export enum ScamCheckFailure {
    GENERAL = 'general',
    BUSY = 'busy',
}

export const MIN_SCAM_CHECK_REASONS = 2;
export const MIN_NOT_SURE_REASONS = 1;
export const MAX_SCAM_CHECK_REASONS = 3;

interface ScamCheckAttachment {
    name: string;
    mimeType: string;
}

export interface ScamCheckInput {
    senderAddress: string;
    senderName: string;
    subject: string;
    differingReplyTos: string[];
    dmarcFailed: boolean;
    autoFlaggedPhishing: boolean;
    suspicious: boolean;
    senderInContacts: boolean;
    senderNameMatchesOtherContact: boolean;
    links: VisibleLink[];
    attachments: ScamCheckAttachment[];
    body: string;
    concealedTextRemoved: boolean;
}

export interface ScamCheckReason {
    reason: string;
    quote: string;
}

export interface ScamCheckResult {
    verdict: ScamCheckVerdict;
    reasons: ScamCheckReason[];
    injectionAttempt: boolean;
}

export class ScamCheckReplyError extends Error {
    name = 'ScamCheckReplyError';
}
