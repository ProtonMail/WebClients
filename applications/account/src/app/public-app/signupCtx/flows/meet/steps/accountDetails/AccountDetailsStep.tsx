import { APPS } from '@proton/shared/lib/constants';

import { SignupFooter } from '../../../../shared/layout/SignupFooter';
import { SignupMain } from '../../../../shared/layout/SignupMain';
import { SignupWrapper } from '../../../../shared/layout/SignupWrapper';
import Header from '../../components/Layout/Header';
import MeetLayout from '../../components/MeetLayout';
import AccountDetailsForm from './AccountDetailsForm';

import '../../../../shared/styles/arizona.scss';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    return (
        <MeetLayout>
            <Header showSignIn />

            <SignupWrapper minHeight="calc(100vh - 5.625rem - 3.75rem)">
                <SignupMain maxWidth="28rem" className="z-1">
                    <AccountDetailsForm onSuccess={onSuccess} />
                </SignupMain>
            </SignupWrapper>

            <SignupFooter app={APPS.PROTONMEET} />
        </MeetLayout>
    );
};

export default AccountDetailsStep;
