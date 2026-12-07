import { c } from 'ttag';

import DriveLogo from '@proton/components/components/logo/DriveLogo';
import { DRIVE_APP_NAME, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import driveSpotlightImg from '@proton/styles/assets/img/permanent-offer/drive_offer_spotlight.svg';

const SaveToDriveSpotlightContent = () => {
    const driveLogo = (
        <DriveLogo
            key="save-to-drive-spotlight-logo"
            variant="glyph-only"
            size={5}
            hasTitle={false}
            aria-labelledby={undefined}
            aria-label={c('Action').t`Save to ${DRIVE_APP_NAME}`}
            focusable="false"
            className="align-middle"
        />
    );

    // translator: The variable "driveLogo" is the Proton Drive logo, shown as an image inside the sentence
    // Full string for reference: Click on [Drive logo] to save email attachments to Drive, encrypted.
    const text = c('Spotlight')
        .jt`Click on ${driveLogo} to save email attachments to ${DRIVE_SHORT_APP_NAME}, encrypted.`;

    return (
        <div className="flex flex-nowrap items-start gap-4">
            <img src={driveSpotlightImg} alt="" className="w-custom shrink-0" style={{ '--w-custom': '3.75rem' }} />
            <div>
                <p className="mt-0 mb-1 text-bold">{c('Spotlight').t`New: save attachments to ${DRIVE_APP_NAME}`}</p>
                <p className="m-0">{text}</p>
            </div>
        </div>
    );
};

export default SaveToDriveSpotlightContent;
