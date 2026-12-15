import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import useLocalState from '@proton/components/hooks/useLocalState';
import { APPS, BRAND_NAME } from '@proton/shared/lib/constants';

/**
 * `Banner` restyles its action after its variant, which would make this an info-coloured button. The design keeps it
 * neutral, so the `shape` and `color` the banner passes in are ignored; only its `size` is kept.
 */
const SetUpDomainButton = ({ size }: { size?: 'small' }) => (
    <ButtonLike
        as={SettingsLink}
        path="/domain-names"
        app={APPS.PROTONMAIL}
        target="_self"
        shape="outline"
        color="weak"
        size={size}
    >
        {c('Action').t`Set up a domain`}
    </ButtonLike>
);

/**
 * Points an organization that cannot add users yet at the one thing that unblocks it: a verified domain. Dismissing
 * it only hides the banner; "Add user" stays disabled and explains why in its tooltip.
 */
const SetUpDomainBanner = ({ canUseProtonSubdomain }: { canUseProtonSubdomain: boolean }) => {
    const [user] = useUser();
    const [dismissed, setDismissed] = useLocalState(false, `${user.ID}-set-up-domain-banner-dismissed`);

    if (dismissed) {
        return null;
    }

    return (
        <Banner
            className="py-0.5 mb-12"
            variant={BannerVariants.INFO}
            onDismiss={() => setDismissed(true)}
            action={<SetUpDomainButton />}
        >
            {canUseProtonSubdomain
                ? c('Info').t`Connect a domain or claim a ${BRAND_NAME} subdomain to add users.`
                : c('Info').t`Connect a domain to add users.`}
        </Banner>
    );
};

export default SetUpDomainBanner;
