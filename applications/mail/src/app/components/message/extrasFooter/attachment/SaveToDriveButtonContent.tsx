import { c } from 'ttag';

import type { CircleLoaderSize } from '@proton/atoms/CircleLoader/CircleLoader';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import DriveLogo from '@proton/components/components/logo/DriveLogo';
import type { IconSize } from '@proton/icons/types';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';

export const getSaveToDriveTitle = () => {
    return c('Action').t`Save to ${DRIVE_APP_NAME}`;
};

interface Props {
    saving: boolean;
    logoSize: IconSize;
    loaderSize?: CircleLoaderSize;
}

/** Drive's logo, or a loader while the attachment saves: the inside of every Save to Drive button. */
const SaveToDriveButtonContent = ({ saving, logoSize, loaderSize }: Props) => {
    if (saving) {
        return <CircleLoader className="m-auto" size={loaderSize} />;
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
