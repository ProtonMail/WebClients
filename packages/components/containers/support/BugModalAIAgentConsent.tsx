import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import Toggle from '../../components/toggle/Toggle';

interface Props {
    showOptOut: boolean;
    aiAgentConsent: boolean;
    onAIAgentConsentChange: (value: boolean) => void;
    disabled?: boolean;
}

const BugModalAIAgentConsent = ({ showOptOut, aiAgentConsent, onAIAgentConsentChange, disabled }: Props) => {
    if (!showOptOut) {
        return null;
    }

    const learnMoreLink = (
        <Href key="learn-more" href={getKnowledgeBaseUrl('/zendesk')}>
            {c('Link').t`Learn more`}
        </Href>
    );

    return (
        <div className="mt-4">
            <p className="color-weak text-sm mt-0 mb-2">
                {c('Info')
                    .jt`Based on your query, an AI assistant might ask you for more information or provide you a solution before transferring you to a human advisor. ${learnMoreLink}`}
            </p>
            <Toggle
                id="aiAgentConsent"
                checked={aiAgentConsent}
                onChange={({ target: { checked } }) => onAIAgentConsentChange(checked)}
                disabled={disabled}
            >
                {c('Label').t`Let our AI help with this request`}
            </Toggle>
        </div>
    );
};

export default BugModalAIAgentConsent;
