import type { OneTimeCodeSource } from '@proton/mail-message/helpers/message/otp/OneTimeCodeDetector';
import OneTimeCodeDetector from '@proton/mail-message/helpers/message/otp/OneTimeCodeDetector';
import { getOtpGate, isRecentEmail } from '@proton/mail-message/helpers/message/otp/shouldRunOtpExtraction';
import { isThirdPartyRegistration } from '@proton/shared/lib/mail/messages';

import { getNumMessages } from '../../helpers/conversation';
import { getDate, isElementConversation } from '../../helpers/elements';
import type { Element } from '../../models/element';
import type { SavedOneTimeCode } from '../../store/oneTimeCodes/oneTimeCodesSlice';
import type { ListOneTimeCode } from './ItemOneTimeCode';

interface Params {
    element: Element;
    labelID: string;
    senderAddress: string | undefined;
    isDetectionEnabled: boolean;
    savedCode: SavedOneTimeCode | undefined;
    now: number;
}

export interface ResolvedListOneTimeCode extends ListOneTimeCode {
    /** List telemetry reports this source even when a saved code is shown. */
    titleCodeSource: OneTimeCodeSource | null;
    /** Always null for a conversation, whose subject can be an older message's. */
    codeToSave: string | null;
}

/** The one-time code a list row shows: the one in the subject first, else the saved code. */
export const getListOneTimeCode = ({
    element,
    labelID,
    senderAddress,
    isDetectionEnabled,
    savedCode,
    now,
}: Params): ResolvedListOneTimeCode | null => {
    if (!isDetectionEnabled) {
        return null;
    }

    const subject = element.Subject ?? '';
    // `getDate` is the displayed date: for a conversation it is the per-label context time, since
    // `element.Time` can be unset on freshly arrived elements.
    const time = getDate(element, labelID).getTime();
    const isConversation = isElementConversation(element);
    const thirdPartyRegistration = isConversation
        ? !!element.IsThirdPartyRegistration
        : isThirdPartyRegistration(element);
    const gateSource = getOtpGate(
        { subject, sender: senderAddress, isThirdPartyRegistration: thirdPartyRegistration },
        time,
        now
    );
    if (!gateSource) {
        return null;
    }

    const title = OneTimeCodeDetector.extractFromTitle({ subject, timestamp: Math.floor(time / 1000) });
    const savedCodeValue = savedCode && isRecentEmail(savedCode.timestampMs, now) ? savedCode.code : null;
    // The conversation subject only changes to a shorter one, so with several messages it can hold an older code.
    const isTitleCodeShown = !isConversation || getNumMessages(element, labelID) <= 1;

    return {
        code: (isTitleCodeShown ? title.code : null) ?? savedCodeValue,
        titleCodeSource: title.source,
        gateSource,
        codeToSave: isConversation ? null : title.code,
    };
};
