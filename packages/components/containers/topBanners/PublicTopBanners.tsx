import type { ReactNode } from 'react';

import BadAppVersionBanner from './BadAppVersionBanner';
import { BrowserSupportNotice } from './BrowserSupportNotice';
import OnlineTopBanner from './OnlineTopBanner';
import TorWarningBanner from './TorWarningBanner';

interface Props {
    children?: ReactNode;
    showBrowserSupportNotice?: boolean;
}

const PublicTopBanners = ({ children, showBrowserSupportNotice = true }: Props) => {
    return (
        <>
            <TorWarningBanner />
            <OnlineTopBanner />
            <BadAppVersionBanner />
            {showBrowserSupportNotice && <BrowserSupportNotice />}
            {children}
        </>
    );
};

export default PublicTopBanners;
