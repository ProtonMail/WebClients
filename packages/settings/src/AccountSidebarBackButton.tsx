import { forwardRef } from 'react';

import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import type { AppLinkProps } from '@proton/components/components/link/AppLink';
import AppLink from '@proton/components/components/link/AppLink';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';

export const AccountSidebarBackButton = forwardRef<HTMLAnchorElement, AppLinkProps>(function AccountSidebarBackButton(
    { children, ...rest },
    ref
) {
    return (
        <ButtonLike
            ref={ref}
            as={AppLink}
            size="large"
            color="weak"
            shape="solid"
            fullWidth
            className="flex items-center justify-center flex-nowrap gap-2"
            {...rest}
        >
            <IcArrowLeft className="rtl:mirror shrink-0" />
            <span className="text-ellipsis">{children ? children : c('Navigation').t`Back`}</span>
        </ButtonLike>
    );
});
