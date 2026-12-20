import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { ProgressRing } from '@proton/charts/ProgressRing';
import DriveLogo from '@proton/components/components/logo/DriveLogo';
import type { IconSize } from '@proton/icons/types';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import { formatIntlPercent } from '@proton/shared/lib/i18n/formatIntlPercent';
import clamp from '@proton/utils/clamp';

/** Undefined while busy. Rounded down, so 100% only shows once the save is done. */
export const getShownPercentage = (percentage?: number): number | undefined => {
    if (percentage === undefined || !Number.isFinite(percentage)) {
        return undefined;
    }
    return Math.floor(clamp(percentage, 0, 100));
};

export const getSaveToDriveTitle = () => {
    return c('Action').t`Save to ${DRIVE_APP_NAME}`;
};

export const getSavingToDriveTitle = (percentage?: number) => {
    const shownPercentage = getShownPercentage(percentage);
    if (shownPercentage === undefined) {
        return c('Info').t`Saving to ${DRIVE_APP_NAME}…`;
    }
    const formattedPercentage = formatIntlPercent(shownPercentage);
    return c('Info').t`Saving to ${DRIVE_APP_NAME}… ${formattedPercentage}`;
};

interface Props {
    saving: boolean;
    /** The save's percentage, undefined while the file is still being prepared. */
    percentage?: number;
    logoSize: IconSize;
}

/** Drive's logo, or while the attachment saves a spinner then a ring filling up: the inside of every Save to Drive button. */
const SaveToDriveButtonContent = ({ saving, percentage, logoSize }: Props) => {
    if (saving) {
        const sizeInPixels = logoSize * 4;
        const shownPercentage = getShownPercentage(percentage);

        if (shownPercentage === undefined) {
            return <CircleLoader className="m-auto color-primary" style={{ fontSize: `${sizeInPixels}px` }} />;
        }

        return (
            <ProgressRing
                progress={shownPercentage}
                size={sizeInPixels}
                strokeWidth={(sizeInPixels * 2) / 16}
                rounded
                tone="current"
                className="save-to-drive-ring m-auto color-primary"
            />
        );
    }

    return (
        <DriveLogo
            variant="glyph-only"
            size={logoSize}
            hasTitle={false}
            aria-hidden="true"
            focusable="false"
            className="m-auto"
        />
    );
};

export default SaveToDriveButtonContent;
