import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';

import type { Props } from './BugModal';
import BugModal from './BugModal';

const AuthenticatedBugModal = (props: Omit<Props, 'username' | 'email' | 'isPaidUser'>) => {
    const [{ Name = '', Email, isPaid }] = useUser();
    const [userSettings] = useUserSettings();
    const [addresses = []] = useAddresses();
    const email = Email || addresses[0]?.Email || userSettings?.Email?.Value;
    return <BugModal username={Name} email={email} isPaidUser={isPaid} {...props} />;
};

export default AuthenticatedBugModal;
