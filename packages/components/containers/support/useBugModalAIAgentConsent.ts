import { useState } from 'react';

import { useFlag } from '@proton/unleash/useFlag';

export const useBugModalAIAgentConsent = (isPaidUser: boolean) => {
    const isAIAgentFlagOn = useFlag('SupportTicketAIAgent');
    const isOptOutFlagOn = useFlag('SupportTicketAIAgentOptOut');

    const showDisclaimer = isAIAgentFlagOn && !isPaidUser;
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
