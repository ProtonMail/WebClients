import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import userExclamation from '../../../assets/user-exclamation.svg';
import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import type { ForgotPasswordStepProps } from '../../wizard/forgotPasswordStep';

export const MemberApprovalExpired = ({ onBack }: ForgotPasswordStepProps) => {
    return (
        <>
            <Header onBack={onBack} />
            <Content>
                <div className="flex flex-column items-center">
                    <img src={userExclamation} alt="" className="mb-6" />
                    <div className="h2 text-bold mb-2">{c('Title').t`Approval expired`}</div>
                    <div className="text-center color-weak mb-8">
                        {c('Info')
                            .t`Your administrator's approval expired before you set a new password. Start over and ask your administrator to approve your password reset again.`}
                    </div>
                    {onBack && (
                        <Button size="large" shape="outline" color="weak" fullWidth onClick={onBack}>
                            {c('Action').t`Start over`}
                        </Button>
                    )}
                </div>
            </Content>
        </>
    );
};
