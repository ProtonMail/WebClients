import type { IconComponent } from '@proton/icons/component';
import { IcDesktop } from '@proton/icons/icons/IcDesktop';
import { IcMobile } from '@proton/icons/icons/IcMobile';

/**
 * Mobile apps' client IDs name their platform, e.g. android-mail or ios-pass (also the start of an auth log's app
 * version, like android-vpn@3.0.3): everything else is web or desktop
 */
export const getClientIcon = (clientID: string): IconComponent => {
    const lowerCaseClientID = clientID.toLowerCase();
    return lowerCaseClientID.startsWith('android-') || lowerCaseClientID.startsWith('ios-') ? IcMobile : IcDesktop;
};
