import type { ReactNode } from 'react';
import { useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import withPermissionGuard from '@proton/components/components/orgPermissions/withPermissionGuard';

const CLOSE_DELAY_MS = 150;

const GuardedEditButton = withPermissionGuard('account.gateway.update')(Button);

interface Props {
    label: string;
    title: string;
    children: ReactNode;
}

export const GatewayAccessBreakdown = ({ label, title, children }: Props) => {
    const { anchorRef, isOpen, open, close } = usePopperAnchor<HTMLButtonElement>();
    const closeTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    // Entering the panel cancels the close, so the pointer can move from the count into it
    const show = () => {
        clearTimeout(closeTimeoutRef.current);
        open();
    };
    const hideSoon = () => {
        closeTimeoutRef.current = setTimeout(close, CLOSE_DELAY_MS);
    };

    return (
        <>
            <InlineLinkButton
                ref={anchorRef}
                className="text-underline-dashed color-inherit"
                onMouseEnter={show}
                onMouseLeave={hideSoon}
                onFocus={show}
                onClick={show}
            >
                {label}
            </InlineLinkButton>
            <Dropdown
                isOpen={isOpen}
                anchorRef={anchorRef}
                onClose={close}
                onMouseEnter={show}
                onMouseLeave={hideSoon}
                originalPlacement="bottom-start"
                disableFocusTrap
                autoClose={false}
                size={{ maxWidth: '20em' }}
            >
                <div className="p-4 flex flex-column gap-2">
                    <div className="flex flex-nowrap items-center justify-space-between gap-2">
                        <h4 className="text-rg text-semibold">{title}</h4>
                        <GuardedEditButton size="small" shape="ghost" color="norm" onClick={() => {}}>
                            {c('Action').t`Edit`}
                        </GuardedEditButton>
                    </div>
                    <ul className="unstyled m-0 flex flex-column gap-1">{children}</ul>
                </div>
            </Dropdown>
        </>
    );
};
