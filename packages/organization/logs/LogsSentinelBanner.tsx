import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { selectUserSentinel } from '@proton/account/recovery/sentinelSelectors';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { type APP_NAMES, PROTON_SENTINEL_NAME } from '@proton/shared/lib/constants';

import { useSentinelUpgrade } from '../sentinel/useSentinelUpgrade';

interface Props {
    app: APP_NAMES;
    /** The Sentinel page, linked when the plan includes Sentinel but it's off */
    sentinelPath?: string;
}

/**
 * Account monitor (Security subpage and the account lite app): while Sentinel is off, what it would add to the logs, at the top of their card. Plans
 * that include Sentinel get a link to its page, others the upgrade; members who can't change the plan only the text.
 * Same Sentinel state as the Sentinel page, which counts an organization's setting.
 */
const LogsSentinelBanner = ({ app, sentinelPath }: Props) => {
    const { checked, eligible } = useSelector(selectUserSentinel);
    const { canUpgrade, upgrade, loading } = useSentinelUpgrade({ app, variant: 'user' });

    // Without a Sentinel page to send them to, plans that include it have nothing to act on here
    if (checked || (eligible && !sentinelPath)) {
        return null;
    }

    const activateText = c('Action').t`Activate ${PROTON_SENTINEL_NAME}`;
    const action = (() => {
        if (eligible && sentinelPath) {
            return (
                <ButtonLike as={Link} to={sentinelPath} className="text-semibold">
                    {activateText}
                </ButtonLike>
            );
        }
        if (!eligible && canUpgrade) {
            return (
                <Button onClick={upgrade} disabled={loading} className="text-semibold">
                    {activateText}
                </Button>
            );
        }
        return undefined;
    })();

    return (
        <Banner
            variant={BannerVariants.INFO}
            noIcon
            // Banner adds 8px of its own: with these, 16px top and bottom and 24px on the sides
            className="rounded-none border-none px-4 py-2"
            action={action}
        >
            {c('Info')
                .t`Activate ${PROTON_SENTINEL_NAME} to start tracking locations, internet provider, and suspicious activity.`}
        </Banner>
    );
};

export default LogsSentinelBanner;
