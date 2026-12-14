import { c } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { getIsSignInRestricted, getSignInIdentifiers } from '@proton/account/signInRestriction/helpers';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcArrowInToRectangle } from '@proton/icons/icons/IcArrowInToRectangle';

interface Props {
    to: string;
    title: string;
}

const SignInRestrictionBadge = () => {
    const [user, loadingUser] = useUser();
    const [addresses = [], loadingAddresses] = useAddresses();
    const [userSettings, loadingUserSettings] = useUserSettings();

    if (loadingUser || loadingAddresses || loadingUserSettings) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading />;
    }

    const isRestricted = getIsSignInRestricted(userSettings.LoginIdentifierPolicy);

    if (!isRestricted) {
        return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
    }

    const { username, primaryEmail } = getSignInIdentifiers(user, addresses);

    return (
        <span className="flex gap-3 items-center">
            <StatusBadge status={StatusBadgeStatus.On} text={c('Status').t`On`} />
            <span className="color-weak text-ellipsis">{username || primaryEmail}</span>
        </span>
    );
};

const SignInRestrictionNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcArrowInToRectangle} title={title}>
            <SignInRestrictionBadge />
        </SettingsNavItem>
    );
};

export default SignInRestrictionNavItem;
