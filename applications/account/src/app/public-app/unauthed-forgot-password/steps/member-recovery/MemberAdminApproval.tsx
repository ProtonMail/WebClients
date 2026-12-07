import { c } from 'ttag';

import { MemberAdminApprovalContent } from '@proton/account-recovery/memberRecovery/MemberAdminApprovalContent';

import { UserNameWithIcon } from '../../../components/username/UserNameWithIcon';
import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import {
    selectMemberApprovalFailed,
    selectMemberConfirmationCode,
    selectUsername,
} from '../../state-machine/UnauthedForgotPasswordStateMachine';
import { ForgotPasswordContext } from '../../wizard/ForgotPasswordContext';
import type { ForgotPasswordStepProps } from '../../wizard/forgotPasswordStep';

export const MemberAdminApproval = ({ onBack }: ForgotPasswordStepProps) => {
    const { send } = ForgotPasswordContext.useActorRef();
    const username = ForgotPasswordContext.useSelector(selectUsername);
    const confirmationCode = ForgotPasswordContext.useSelector(selectMemberConfirmationCode);
    const failed = ForgotPasswordContext.useSelector(selectMemberApprovalFailed);

    return (
        <>
            <Header
                title={c('Title').t`Ask your administrator to approve`}
                subTitle={username ? <UserNameWithIcon username={username} /> : undefined}
                onBack={onBack}
            />
            <Content>
                <MemberAdminApprovalContent
                    confirmationCode={confirmationCode}
                    failed={failed}
                    onRetry={() => send({ type: 'decision.confirm' })}
                />
            </Content>
        </>
    );
};
