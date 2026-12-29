import type { ButtonHTMLAttributes, DetailedHTMLProps, ReactElement, Ref } from 'react';
import { forwardRef } from 'react';

import { c } from 'ttag';

import { DropdownCaret } from '@proton/atoms/Dropdown/DropdownCaret';
import { NotificationDot } from '@proton/atoms/NotificationDot/NotificationDot';
import type { ThemeColor } from '@proton/colors/types';
import { shouldDisplayEmailNextToName } from '@proton/shared/lib/helpers/email';
import { getInitials } from '@proton/shared/lib/helpers/string';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import { getAvatarColor } from '../../helpers/getAvatarColor';
import { useIsNgc } from '../../hooks/useIsNgc';

import './UserDropdownButton.scss';

export interface Props extends DetailedHTMLProps<ButtonHTMLAttributes<HTMLButtonElement>, HTMLButtonElement> {
    user: UserModel;
    className?: string;
    isOpen?: boolean;
    notification?: ThemeColor;
    dropdownIcon?: ReactElement;
    /** Shows only the initials. The name and email stay available to screen readers. */
    compact?: boolean;
}

const UserDropdownButton = (
    { user, isOpen, notification, dropdownIcon, compact, ...rest }: Props,
    ref: Ref<HTMLButtonElement>
) => {
    const { Email, DisplayName, Name } = user;
    const nameToDisplay = DisplayName || Name || ''; // nameToDisplay can be falsy for external account
    // DisplayName is null for VPN users without any addresses, cast to undefined in case Name would be null too.
    const initials = getInitials(nameToDisplay || Email || '');
    const isNgc = useIsNgc();
    const isAvatarColorEnabled = useFlag('AvatarColorWebUserDropDown');
    const avatarColor = isAvatarColorEnabled ? getAvatarColor(nameToDisplay || Email || 'User') : undefined;
    const showEmail = shouldDisplayEmailNextToName(nameToDisplay, Email);
    // A name that is just the email is displayed like a missing name
    const showName = !!nameToDisplay && (showEmail || !Email);
    const title = [showName ? nameToDisplay : Email, showEmail && `<${Email}>`].filter(isTruthy).join(' ');
    // Without the user-dropdown-text class, whose responsive styles would hide the text from screen readers too
    const textClassName = compact ? 'sr-only' : 'flex-1 lh130 user-dropdown-text';

    return (
        <button
            type="button"
            aria-expanded={isOpen}
            ref={ref}
            {...rest}
            className="max-w-full flex items-center flex-nowrap gap-3 user-dropdown-button relative interactive-pseudo-protrude rounded interactive--no-background"
            title={title}
        >
            <DropdownCaret className="md:hidden ml-1 color-weak" icon={dropdownIcon} isOpen={isOpen} />

            {showName ? (
                <span className={textClassName}>
                    <span
                        className={clsx(
                            'block text-ellipsis user-dropdown-displayName',
                            isNgc ? 'text-semibold' : 'text-sm'
                        )}
                    >
                        {nameToDisplay}
                    </span>
                    {showEmail ? (
                        <span className="block text-ellipsis color-weak text-sm m-0 lh-rg user-dropdown-email">
                            {Email}
                        </span>
                    ) : null}
                </span>
            ) : (
                <span className={textClassName}>
                    <span className="block text-ellipsis user-dropdown-displayName">{Email}</span>
                </span>
            )}
            <span
                className={clsx(
                    'my-auto p-1 inline-block relative flex shrink-0 user-initials',
                    isNgc ? 'rounded-lg user-initials--bigger text-semibold' : 'text-sm rounded border',
                    avatarColor && 'user-initials--avatar-color'
                )}
                style={avatarColor ? { '--avatar-color': avatarColor } : undefined}
                aria-hidden="true"
            >
                <span className="m-auto">{initials}</span>
            </span>
            {notification && (
                <NotificationDot
                    color={notification}
                    className="absolute top-0 right-0 notification-dot--top-right"
                    alt={c('Info').t`Attention required`}
                />
            )}
        </button>
    );
};

export default forwardRef<HTMLButtonElement, Props>(UserDropdownButton);
