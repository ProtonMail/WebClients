import type { MouseEvent, ReactNode, Ref } from 'react';
import { useRef } from 'react';

import { c } from 'ttag';

import clsx from '@proton/utils/clsx';

import { useIsNgc } from '../../hooks/useIsNgc';
import { MAIN_CONTENT_ID } from '../layout/constants';

interface Props {
    containerRef?: Ref<HTMLDivElement>;
    header?: ReactNode;
    sidebar: ReactNode;
    children: ReactNode;
    top?: ReactNode;
    bottom?: ReactNode;
    drawerApp?: ReactNode;
}

const PrivateAppContainer = ({ header, sidebar, children, top, bottom, containerRef, drawerApp }: Props) => {
    const mainColumnRef = useRef<HTMLDivElement>(null);
    const isNgc = useIsNgc();

    // Focus instead of following the link, so the URL hash and the router are left alone
    const focusMainContent = (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        // Views without a PrivateMainArea (e.g. while loading) fall back to the column around the page content
        const target = document.getElementById(MAIN_CONTENT_ID) ?? mainColumnRef.current;
        if (!target) {
            return;
        }
        if (!target.hasAttribute('tabindex')) {
            target.setAttribute('tabindex', '-1');
        }
        target.focus();
    };

    // First in the page, before the top banners, which can hold links and buttons
    const skipLink = (
        <a href={`#${MAIN_CONTENT_ID}`} className="sr-only sr-only-focusable" onClick={focusMainContent}>
            {c('Action').t`Skip to main content`}
        </a>
    );

    const app = (
        <div className={clsx('flex flex-row flex-nowrap', isNgc ? 'canvas-app flex-1 min-h-0' : 'h-full')}>
            <div
                className="content-container flex flex-column flex-nowrap overflow-hidden flex-1 relative"
                ref={containerRef}
            >
                {!isNgc && skipLink}
                {!isNgc && top}
                <div
                    className={clsx(
                        'flex-auto flex flex-column flex-nowrap reset4print',
                        !isNgc && 'content ui-prominent'
                    )}
                >
                    <div className={clsx('flex flex-1 flex-nowrap', isNgc && 'canvas-gap')}>
                        {sidebar}
                        <div className="flex flex-column flex-1 flex-nowrap reset4print">
                            <div className="flex flex-1 flex-nowrap">
                                <div
                                    ref={mainColumnRef}
                                    className={clsx(
                                        'main ui-standard flex flex-column flex-nowrap flex-1 reset4print outline-none--at-all',
                                        isNgc && 'canvas-radius canvas-border'
                                    )}
                                >
                                    {header}
                                    {children}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                {bottom}
            </div>
            {drawerApp}
        </div>
    );

    if (!isNgc) {
        return app;
    }

    // NGC: the top banners sit above the canvas, not inside the content container
    return (
        <div className="flex flex-column flex-nowrap h-full">
            {skipLink}
            {top}
            {app}
        </div>
    );
};

export default PrivateAppContainer;
