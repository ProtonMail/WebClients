import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { PROTON_SENTINEL_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import ProtonSentinel from './ProtonSentinel.svg';

interface Props {
    variant: 'user' | 'organization';
}

/** What Sentinel is, next to its illustration. Plans without it get the upgrade banner below (SentinelUpsellBanner) */
const SentinelDescription = ({ variant }: Props) => {
    const learnMoreLink = <Href href={getKnowledgeBaseUrl('/proton-sentinel')}>{c('Link').t`Learn more`}</Href>;

    const introduction =
        variant === 'user'
            ? c('Info')
                  .t`${PROTON_SENTINEL_NAME} is an advanced account protection program powered by sophisticated AI systems and specialists working around the clock to protect you from bad actors and security threats.`
            : c('Info')
                  .t`${PROTON_SENTINEL_NAME} for organizations is an advanced account protection program powered by sophisticated AI systems and specialists working around the clock to protect your organization from bad actors and security threats.`;

    const recommendation =
        variant === 'user'
            ? c('Info')
                  .t`Public figures, journalists, executives, and others who may be the target of cyber attacks are highly encouraged to enable ${PROTON_SENTINEL_NAME}.`
            : c('Info')
                  .t`If your organization has public figures, handles sensitive data, or may be targeted in cyber attacks, you are highly encouraged to enable ${PROTON_SENTINEL_NAME} for everyone in your organization.`;

    return (
        <div className="flex flex-nowrap items-center gap-7">
            <div className="flex-1 flex flex-column gap-2 color-weak">
                <p className="m-0">{introduction}</p>
                <p className="m-0">
                    {recommendation} {learnMoreLink}
                </p>
            </div>
            <img src={ProtonSentinel} alt="" width={64} height={64} className="shrink-0" />
        </div>
    );
};

export default SentinelDescription;
