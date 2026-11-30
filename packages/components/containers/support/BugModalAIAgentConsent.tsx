import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import Toggle from '../../components/toggle/Toggle';

interface Props {
    showDisclaimer: boolean;
    showOptOut: boolean;
    aiAgentConsent: boolean;
    onAIAgentConsentChange: (value: boolean) => void;
    disabled?: boolean;
}

const BugModalAIAgentConsent = ({
    showDisclaimer,
    showOptOut,
    aiAgentConsent,
    onAIAgentConsentChange,
    disabled,
}: Props) => {
    if (!showDisclaimer) {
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
                    .jt`Our AI assistant may collect information from you and offer quick solutions where possible before handing your request over to a human advisor. ${learnMoreLink}`}
            </p>
            {showOptOut && (
                <Toggle
                    id="aiAgentConsent"
                    checked={aiAgentConsent}
                    onChange={({ target: { checked } }) => onAIAgentConsentChange(checked)}
                    disabled={disabled}
                >
                    {c('Label').t`Let our AI help with this request`}
                </Toggle>
            )}
        </div>
    );
};

export default BugModalAIAgentConsent;
