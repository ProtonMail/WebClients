import type { ComponentType } from 'react';

import { c } from 'ttag';

import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcExclamationTriangleFilled } from '@proton/icons/icons/IcExclamationTriangleFilled';
import { IcHourglass } from '@proton/icons/icons/IcHourglass';
import { IcInfoCircleFilled } from '@proton/icons/icons/IcInfoCircleFilled';
import { IcQuestionCircle } from '@proton/icons/icons/IcQuestionCircle';
import type { IconSize } from '@proton/icons/types';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { getBlogURL } from '@proton/shared/lib/helpers/url';

import { ScamCheckFailure, ScamCheckVerdict } from './scamCheckTypes';

export enum ScamCheckTone {
    BRAND = 'brand',
    INFO = 'info',
    WARNING = 'warning',
    DANGER = 'danger',
    WEAK = 'weak',
}

export interface ScamCheckSign {
    label: string;
    heading: string;
    tone: ScamCheckTone;
    Icon: ComponentType<{ className?: string; size?: IconSize }>;
}

export interface ScamCheckFailureSign extends ScamCheckSign {
    text: string;
}

export interface ScamCheckVerdictArticle {
    url: string;
    text: string;
}

export const getScamCheckTitle = (): string => {
    return c('Title').t`${LUMO_SHORT_APP_NAME} Safety Check`;
};

const REPORTABLE_VERDICTS = new Set([
    ScamCheckVerdict.BE_CAREFUL,
    ScamCheckVerdict.LIKELY_SCAM,
    ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS,
]);

export const canReportPhishing = (verdict: ScamCheckVerdict): boolean => {
    return REPORTABLE_VERDICTS.has(verdict);
};

export const getVerdictSign = (verdict: ScamCheckVerdict): ScamCheckSign => {
    const signs: Record<ScamCheckVerdict, ScamCheckSign> = {
        [ScamCheckVerdict.NO_CLEAR_SIGNS]: {
            label: c('Lumo safety check').t`No clear signs`,
            heading: c('Lumo safety check').t`No clear signs of a scam`,
            tone: ScamCheckTone.INFO,
            Icon: IcInfoCircleFilled,
        },
        [ScamCheckVerdict.BE_CAREFUL]: {
            label: c('Lumo safety check').t`Be careful`,
            heading: c('Lumo safety check').t`Be careful with this email`,
            tone: ScamCheckTone.WARNING,
            Icon: IcExclamationCircleFilled,
        },
        [ScamCheckVerdict.LIKELY_SCAM]: {
            label: c('Lumo safety check').t`Likely scam`,
            heading: c('Lumo safety check').t`This looks like a scam`,
            tone: ScamCheckTone.DANGER,
            Icon: IcExclamationTriangleFilled,
        },
        [ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS]: {
            label: c('Lumo safety check').t`Likely phishing`,
            heading: c('Lumo safety check').t`This looks like phishing`,
            tone: ScamCheckTone.DANGER,
            Icon: IcExclamationTriangleFilled,
        },
        [ScamCheckVerdict.NOT_SURE]: {
            label: c('Lumo safety check').t`Not sure`,
            heading: c('Lumo safety check').t`Not sure about this one`,
            tone: ScamCheckTone.WEAK,
            Icon: IcQuestionCircle,
        },
    };
    return signs[verdict];
};

export const getVerdictArticle = (verdict: ScamCheckVerdict): ScamCheckVerdictArticle => {
    const articles: Record<ScamCheckVerdict, ScamCheckVerdictArticle> = {
        [ScamCheckVerdict.LIKELY_PHISHING_OR_MALICIOUS]: {
            url: getBlogURL('/what-is-phishing'),
            text: c('Lumo safety check').t`How to spot a phishing email`,
        },
        [ScamCheckVerdict.LIKELY_SCAM]: {
            url: getBlogURL('/can-phishing-attacks-fool-you'),
            text: c('Lumo safety check').t`How to protect yourself from phishing scams`,
        },
        [ScamCheckVerdict.BE_CAREFUL]: {
            url: getBlogURL('/email-verification'),
            text: c('Lumo safety check').t`How to check whether an email address is legit`,
        },
        [ScamCheckVerdict.NOT_SURE]: {
            url: getBlogURL('/what-is-phishing'),
            text: c('Lumo safety check').t`How to check for phishing in three steps`,
        },
        [ScamCheckVerdict.NO_CLEAR_SIGNS]: {
            url: getBlogURL('/phishing-attacks'),
            text: c('Lumo safety check').t`Phishing signs to look out for`,
        },
    };
    return articles[verdict];
};

export const getFailureSign = (failure: ScamCheckFailure): ScamCheckFailureSign => {
    const signs: Record<ScamCheckFailure, ScamCheckFailureSign> = {
        [ScamCheckFailure.GENERAL]: {
            label: c('Lumo safety check').t`Couldn't check`,
            heading: c('Lumo safety check').t`Couldn't check this email`,
            text: c('Lumo safety check').t`Something went wrong. Try again in a moment.`,
            tone: ScamCheckTone.DANGER,
            Icon: IcExclamationCircleFilled,
        },
        [ScamCheckFailure.BUSY]: {
            label: c('Lumo safety check').t`Busy`,
            heading: c('Lumo safety check').t`Busy right now`,
            text: c('Lumo safety check')
                .t`Too many checks at the moment, or you've reached your limit for now. Try again later.`,
            tone: ScamCheckTone.WARNING,
            Icon: IcHourglass,
        },
    };
    return signs[failure];
};

export const getScamCheckFailure = (error: unknown): ScamCheckFailure => {
    const status = (error as { status?: number } | undefined)?.status;
    return status === HTTP_ERROR_CODES.TOO_MANY_REQUESTS ? ScamCheckFailure.BUSY : ScamCheckFailure.GENERAL;
};
