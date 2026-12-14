import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ContactAdminUpsell from '@proton/components/components/upsell/ContactAdminUpsell';
import { PromotionBanner } from '@proton/components/containers/banner/PromotionBanner';
import { type APP_NAMES, PROTON_SENTINEL_NAME } from '@proton/shared/lib/constants';

import { useSentinelUpgrade } from './useSentinelUpgrade';

interface Props {
    app: APP_NAMES;
    variant: 'user' | 'organization';
}

/** For plans without Sentinel: one line, and the upgrade modal of useSentinelUpgrade. Users who can't change the plan, e.g. organization members, are told to ask their admin */
const SentinelUpsellBanner = ({ app, variant }: Props) => {
    const { canUpgrade, upgrade, loading } = useSentinelUpgrade({ app, variant });

    if (!canUpgrade) {
        return <ContactAdminUpsell />;
    }

    return (
        <PromotionBanner
            rounded="xl"
            mode="banner"
            contentCentered={false}
            description={
                // translator: banner on the Proton Sentinel settings page for plans that don't include it, next to an "Upgrade" button
                <strong>{c('Info').t`Upgrade your plan to get ${PROTON_SENTINEL_NAME}`}</strong>
            }
            cta={
                // Under the text, centered, on small screens; next to it, on the right, from md up
                <div className="flex justify-center md:justify-end">
                    <Button color="norm" shape="ghost" size="small" onClick={upgrade} disabled={loading}>
                        {c('Action').t`Upgrade`}
                    </Button>
                </div>
            }
        />
    );
};

export default SentinelUpsellBanner;
