import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import { DARK_WEB_MONITORING_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import ProtonSentinelPlusLogo from '@proton/styles/assets/img/illustrations/sentinel-shield-bolt-breach-alert.svg';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import clsx from '@proton/utils/clsx';

import { getUpsellText } from '../../../../../containers/credentialLeak/helpers';
import type { SampleBreach } from '../../../../../containers/credentialLeak/models';
import DrawerAppSection from '../../shared/DrawerAppSection';

interface Props {
    onToggleBreaches: () => void;
    hasBreach: boolean;
    sample: SampleBreach | null;
    count: number | null;
}

// translator: full sentence is: Get notified if your password or other data was leaked from a third-party service. <Learn more>
const learnMoreLink = (
    <Href
        key="dark-web-monitoring-learn-more"
        href={getKnowledgeBaseUrl('/dark-web-monitoring')}
        className="inline-block"
    >{c('Link').t`Learn more`}</Href>
);

const learnMoreLinkBreach = (
    <Href
        key="dark-web-monitoring-learn-more-breach"
        href={getKnowledgeBaseUrl('/dark-web-monitoring')}
        className="inline-block color-danger"
    >{c('Link').t`Learn more`}</Href>
);

const FreeUserBreachToggle = ({ onToggleBreaches, hasBreach, sample, count }: Props) => {
    const isNgc = useIsNgc();
    return (
        <DrawerAppSection>
            <div
                className={clsx('flex flex-nowrap items-center gap-2 mt-2', isNgc && 'px-4')}
                data-testid="breach-alert:free:upsell"
            >
                <div className="shrink-0 flex">
                    <img src={ProtonSentinelPlusLogo} alt="" width={22} />
                </div>
                <h3 className="flex-1 text-rg">
                    <label htmlFor="breaches-toggle">{DARK_WEB_MONITORING_NAME}</label>
                </h3>
                <Toggle id="breaches-toggle" onChange={onToggleBreaches} className="shrink-0" />
            </div>
            {hasBreach ? (
                <p className={clsx('mt-1 mb-2 text-sm color-danger', isNgc && 'px-4')}>
                    {getUpsellText(sample, count, learnMoreLinkBreach)}
                </p>
            ) : (
                <p className={clsx('mt-1 mb-2 text-sm color-weak', isNgc && 'px-4')}>
                    {
                        // translator: full sentence is: Get notified if your password or other data was leaked from a third-party service. <Learn more>
                        c('Security Center - Info')
                            .jt`Get notified if your password or other data was leaked from a third-party service. ${learnMoreLink}`
                    }
                </p>
            )}
        </DrawerAppSection>
    );
};

export default FreeUserBreachToggle;
