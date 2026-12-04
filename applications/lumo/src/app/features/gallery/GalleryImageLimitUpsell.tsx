import { c } from 'ttag';

import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import { isLimitExhausted, useRemainingLimits } from '../../services/usageLimitsStore';
import BasicUpgradeButton from '../../upsells/primitives/BasicUpgradeButton';
import useLumoPlusUpsellButtonConfig from '../../upsells/useLumoPlusUpsellButtonConfig';
import { sendUpgradeButtonClickedEvent } from '../../util/telemetry';

import './GalleryImageLimitUpsell.scss';

export const GalleryImageLimitUpsell = () => {
    const remainingLimits = useRemainingLimits();
    const upsellConfig = useLumoPlusUpsellButtonConfig(LUMO_UPSELL_PATHS.GALLERY_IMAGE_LIMIT);

    if (!isLimitExhausted(remainingLimits?.images)) {
        return null;
    }

    const showUpgrade = Boolean(upsellConfig?.onUpgrade || upsellConfig?.path);

    return (
        <div className="gallery-image-limit-upsell flex flex-nowrap items-center justify-space-between gap-3 w-full mb-3 p-4 radius-12">
            <output className="flex-1 min-w-0 m-0 lumo-body-small lumo-color-glyph">
                {showUpgrade
                    ? c('collider_2025: Info')
                          .t`You've reached your image limit for this period. Upgrade to keep creating images.`
                    : c('collider_2025:Title').t`You've reached your image limit`}
            </output>
            {showUpgrade && (
                <BasicUpgradeButton
                    className="shrink-0"
                    path={upsellConfig?.path}
                    onClick={() => {
                        sendUpgradeButtonClickedEvent({
                            feature: LUMO_UPSELL_PATHS.GALLERY_IMAGE_LIMIT,
                            to: upsellConfig?.onUpgrade ? 'modal' : 'path',
                        });
                        upsellConfig?.onUpgrade?.();
                    }}
                />
            )}
        </div>
    );
};
