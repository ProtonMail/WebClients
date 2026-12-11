import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import brave from '@proton/pass/assets/import/brave-icon-48.png';
import chrome from '@proton/pass/assets/import/chrome-icon-48.png';
import edge from '@proton/pass/assets/import/edge-icon-48.png';
import firefox from '@proton/pass/assets/import/firefox-icon-48.png';
import { clients } from '@proton/pass/clients';
import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import { usePassExtensionLink } from '@proton/pass/components/Core/PassExtensionLink';
import { TopBar } from '@proton/pass/components/Layout/Bar/TopBar';
import { useSpotlightFor } from '@proton/pass/components/Spotlight/WithSpotlight';
import { Clients } from '@proton/pass/constants';
import type { SupportedExtensionClient } from '@proton/pass/lib/extension/utils/browser';
import { SpotlightMessage } from '@proton/pass/types/worker/spotlight';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';

const BrowserImages: Record<SupportedExtensionClient, string> = {
    [Clients.Brave]: brave,
    [Clients.Chrome]: chrome,
    [Clients.Edge]: edge,
    [Clients.Firefox]: firefox,
};

export const ExtensionInstallBar: FC = () => {
    const { onLink } = usePassCore();
    const { installed, supportedBrowser } = usePassExtensionLink();
    const spotlight = useSpotlightFor(SpotlightMessage.EXTENSION_INSTALL_BAR);
    const browser = supportedBrowser ? clients[supportedBrowser] : null;

    return supportedBrowser && browser ? (
        <TopBar breakpoint="md" visible={!installed && spotlight.open} onClose={spotlight.close}>
            <img src={BrowserImages[supportedBrowser]} width="24" height="24" alt="" />
            <span>
                {
                    // translator: Install Proton Pass for Brave to quickly autofill your logins.
                    c('Info').t`Install ${PASS_APP_NAME} for ${browser.title} to quickly autofill your logins. `
                }
            </span>
            <Button
                className="button-xs"
                color="norm"
                pill
                shape="solid"
                size="small"
                onClick={() => onLink(browser.link)}
            >
                {c('Action').t`Install extension`}
            </Button>
        </TopBar>
    ) : null;
};
