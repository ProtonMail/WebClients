import { useState } from 'react';

import { useFlag } from '@proton/unleash/useFlag';

export const useBugModalAIAgentConsent = (isPaidUser: boolean) => {
    const isAIAgentFlagOn = useFlag('SupportTicketAIAgent');
    const isOptOutFlagOn = useFlag('SupportTicketAIAgentOptOut');

    const showOptOut = isAIAgentFlagOn && isOptOutFlagOn && isPaidUser;

    const [aiAgentConsent, setAIAgentConsent] = useState(true);

    const hasOptedOut = showOptOut && !aiAgentConsent;

    return {
        showOptOut,
        aiAgentConsent,
        setAIAgentConsent,
        hasAIAgentConsent: isAIAgentFlagOn && isPaidUser && !hasOptedOut,
    };
};
