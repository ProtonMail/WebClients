import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcCross } from '@proton/icons/icons/IcCross';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { MEET_APP_NAME } from '@proton/shared/lib/constants';

import { canOpenInDesktopApp } from '../../utils/desktopAppDetector';
import { useFittingTextVariant } from './useFittingTextVariant';

import './OpenDesktopAppBanner.scss';

const DOWNLOAD_URL = 'https://proton.me/meet/download';

export const OpenDesktopAppBanner = () => {
    const [visible, setVisible] = useState(canOpenInDesktopApp);
    const { rowRef, buttonRef, textVariantsRef, textVariantIndex } = useFittingTextVariant();

    if (!visible) {
        return null;
    }

    const protonMeet = (
        <span key="proton-meet-desktop-app" className="color-norm">
            {MEET_APP_NAME}
        </span>
    );

    // translator: shortest version of "Get the best experience with the Proton Meet desktop app", shown when the window is too narrow for "Get the Proton Meet desktop app"
    const shortestText = c('Info').t`Get the desktop app`;
    const textVariants = [
        // translator: full sentence is "Get the best experience with the Proton Meet desktop app" where "Proton Meet" is emphasized in white color
        c('Info').jt`Get the best experience with the ${protonMeet} desktop app`,
        // translator: full sentence is "Get the Proton Meet desktop app" where "Proton Meet" is emphasized in white color, a shorter version of "Get the best experience with the Proton Meet desktop app" shown when the window is narrow
        c('Info').jt`Get the ${protonMeet} desktop app`,
        shortestText,
    ];
    const isShortestText = textVariantIndex === textVariants.length - 1;
    const downloadAppLabel = c('Action').t`Download app`;

    const handleDownloadApp = () => {
        sendMeetActionsEvent(TelemetryMeetActionsEvents.desktop_app_banner_clicked, { action: 'download' });
        window.open(DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
    };

    return (
        <div
            className="open-desktop-app-banner w-full py-4 px-2 grid items-center shrink-0"
            style={{ gridTemplateColumns: 'auto minmax(0, 1fr) auto' }}
        >
            <div />
            <div ref={rowRef} className="flex flex-nowrap items-center justify-center gap-4 ml-5">
                <div className="relative overflow-hidden color-weak text-semibold text-xs md:text-rg">
                    <div
                        ref={textVariantsRef}
                        aria-hidden="true"
                        className="absolute flex flex-column items-start visibility-hidden"
                    >
                        {textVariants.map((text, index) => (
                            <span key={index} className="text-nowrap">
                                {text}
                            </span>
                        ))}
                    </div>
                    <div className="text-ellipsis md:hidden" title={isShortestText ? shortestText : undefined}>
                        {textVariants[textVariantIndex]}
                    </div>
                    <div className="hidden md:block">{textVariants[0]}</div>
                </div>
                <Button ref={buttonRef} className="primary rounded-full shrink-0" onClick={handleDownloadApp}>
                    <span aria-hidden="true">
                        <span className="md:hidden">
                            {
                                // translator: short label of the "Download app" button that downloads the Proton Meet desktop app, shown when the window is narrow. Use the same word as in the translation of "Download app": the button's screen reader name stays "Download app"
                                c('Action').t`Download`
                            }
                        </span>
                        <span className="hidden md:inline">{downloadAppLabel}</span>
                    </span>
                    <span className="sr-only">
                        {downloadAppLabel} {c('Accessibility').t`(opens in new tab)`}
                    </span>
                </Button>
            </div>
            <button
                onClick={() => setVisible(false)}
                aria-label={c('Action').t`Close`}
                className="ml-2 mr-4 cursor-pointer"
            >
                <IcCross className="color-weak" size={5} alt={c('Action').t`Close`} />
            </button>
        </div>
    );
};
