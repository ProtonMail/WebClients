import { useState } from 'react';

import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

export const useBugModalAIAgentConsent = (appName: APP_NAMES, isPaidUser: boolean) => {
    const isAIAgentFlagOn = useFlag('SupportTicketAIAgent');
    const isOptOutFlagOn = useFlag('SupportTicketAIAgentOptOut');

    const showDisclaimer = appName === APPS.PROTONMAIL && isPaidUser && isAIAgentFlagOn;
    const showOptOut = showDisclaimer && isOptOutFlagOn;

    const [aiAgentConsent, setAIAgentConsent] = useState(true);

    const hasOptedOut = showOptOut && !aiAgentConsent;

    return {
        showDisclaimer,
        showOptOut,
        aiAgentConsent,
        setAIAgentConsent,
        hasAIAgentConsent: showDisclaimer && !hasOptedOut,
    };
};
