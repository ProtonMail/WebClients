import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { useFlag } from '@proton/unleash/useFlag';

import { LUMO_BUSINESS_PATH } from '../../constants';
import { getMarketingUrl } from '../../util/marketingUrls';

/** The marketing page for Lumo's business plans. */
export const useLumoBusinessUrl = () => {
    const showNewMarketingLinks = useFlag('LumoNewMarketingLinks');
    return showNewMarketingLinks ? getMarketingUrl(LUMO_BUSINESS_PATH) : 'https://lumo.proton.me/business';
};

interface LumoB2BUpsellLinkProps {
    className: string;
    children?: React.ReactNode;
}
const LumoB2BUpsellLink = ({ className, children }: LumoB2BUpsellLinkProps) => {
    const href = useLumoBusinessUrl();
    return (
        <Href href={href} className={className}>
            {children || c('collider_2025: Top nav link').t`For Business`}
        </Href>
    );
};

export default LumoB2BUpsellLink;
