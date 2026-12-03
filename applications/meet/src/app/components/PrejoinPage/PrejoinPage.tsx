import type { ReactNode } from 'react';

import { PageHeader } from '../PageHeader/PageHeader';

import './PrejoinPage.scss';

export const PrejoinPage = ({ children }: { children: ReactNode }) => {
    return (
        <div className="prejoin-page h-full relative flex flex-column flex-nowrap">
            <div className="prejoin-background" aria-hidden="true">
                <div className="prejoin-glow prejoin-glow--norm" />
                <div className="prejoin-glow prejoin-glow--ground" />
                <div className="prejoin-glow prejoin-glow--deep" />
                <div className="prejoin-glow prejoin-glow--bot" />
                <div className="prejoin-glow prejoin-glow--main" />
            </div>
            {children}
        </div>
    );
};

export const PrejoinHeader = ({ isInstantJoin }: { isInstantJoin?: boolean }) => {
    return (
        <div className="w-full prejoin-padding-x shrink-0">
            <PageHeader showAppSwitcher={false} isInstantJoin={isInstantJoin} />
        </div>
    );
};
