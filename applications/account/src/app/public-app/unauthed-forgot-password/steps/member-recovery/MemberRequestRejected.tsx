import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import userExclamation from '../../../assets/user-exclamation.svg';
import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import type { ForgotPasswordStepProps } from '../../wizard/forgotPasswordStep';

/** An administrator rejected the member's password reset. */
export const MemberRequestRejected = ({ onBack }: ForgotPasswordStepProps) => {
    return (
        <>
            <Header onBack={onBack} />
            <Content>
                <div className="flex flex-column items-center">
                    <img src={userExclamation} alt="" className="mb-6" />
                    <div className="h2 text-bold mb-2">{c('Title').t`Request denied`}</div>
                    <div className="text-center color-weak mb-8">
                        {c('Info')
                            .t`An administrator denied your password reset. Contact your administrator if the problem persists.`}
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
