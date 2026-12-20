import { Suspense, lazy, useRef, useState } from 'react';

import { c } from 'ttag';

import { IcAppSwitch } from '@proton/icons/icons/IcAppSwitch';
import { BRAND_NAME } from '@proton/shared/lib/constants';

const AppsMenu = lazy(() => import(/* webpackChunkName: "apps-menu" */ './AppsDropdown'));

/**
 * The button of the menu of Proton's apps. The menu holds every product's logo, some 60 KB to download that most
 * visits never open: it loads as soon as the button is pointed at, focused or pressed. Until then the button is drawn
 * alone, the same as the menu's own; one pressed before the menu has loaded opens it when it has.
 */
export const AppsMenuButton = ({ isSignedIn }: { isSignedIn: boolean }) => {
    const [isWanted, setIsWanted] = useState(false);
    const isOpenWanted = useRef(false);
    const boxRef = useRef<HTMLDivElement>(null);

    const handleReady = () => {
        if (isOpenWanted.current) {
            isOpenWanted.current = false;
            boxRef.current?.querySelector('button')?.click();
        }
    };

    const placeholder = (
        <button
            type="button"
            className="text-nowrap apps-dropdown-button shrink-0"
            title={c('Apps dropdown').t`${BRAND_NAME} applications`}
            aria-expanded={false}
            onPointerEnter={() => setIsWanted(true)}
            onFocus={() => setIsWanted(true)}
            onClick={() => {
                isOpenWanted.current = true;
                setIsWanted(true);
            }}
        >
            <IcAppSwitch size={6} className="apps-dropdown-button-icon shrink-0 no-print" />
        </button>
    );

    return (
        <div ref={boxRef} className="display-contents">
            {isWanted ? (
                <Suspense fallback={placeholder}>
                    <AppsMenu isSignedIn={isSignedIn} onReady={handleReady} />
                </Suspense>
            ) : (
                placeholder
            )}
        </div>
    );
};
