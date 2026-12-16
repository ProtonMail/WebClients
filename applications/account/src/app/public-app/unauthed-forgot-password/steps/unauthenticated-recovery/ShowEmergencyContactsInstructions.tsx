import { useEffect } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Href } from '@proton/atoms/Href/Href';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import { ACCOUNT_APP_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import { UserNameWithIcon } from '../../../components/username/UserNameWithIcon';
import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import { useResetPasswordTelemetry } from '../../../reset/resetPasswordTelemetry';
import { selectUsername } from '../../state-machine/UnauthedForgotPasswordStateMachine';
import { ForgotPasswordContext } from '../../wizard/ForgotPasswordContext';
import type { ForgotPasswordStepProps } from '../../wizard/forgotPasswordStep';

export const ShowEmergencyContactsInstructions = ({ onBack }: ForgotPasswordStepProps) => {
    const { send } = ForgotPasswordContext.useActorRef();
    const username = ForgotPasswordContext.useSelector(selectUsername);

    const { sendResetPasswordStepLoad } = useResetPasswordTelemetry();
    useEffect(() => {
        sendResetPasswordStepLoad({
            step: 'unauthenticatedRecoveryEmergencyContactInstructions',
        });
    }, []);

    return (
        <>
            <Header
                title={c('Title').t`Ask your emergency contacts for help`}
                subTitle={<UserNameWithIcon username={username} />}
                onBack={onBack}
            />
            <Content>
                <p className="m-0">{c('Info')
                    .t`If your account is managed by an organization, contact your administrator to reset your password.`}</p>
                <div className="mt-6">
                    <p className="m-0 text-semibold text-lg">{c('Info')
                        .t`How your emergency contact can change your password for you:`}</p>
                    <ol className="my-2">
                        <li>
                            {getBoldFormattedText(
                                c('Info')
                                    .t`Ask them to sign in to their ${ACCOUNT_APP_NAME} in the browser, and go to **Settings → All settings → Recovery → Emergency access→ People who trust me.**`
                            )}
                        </li>
                        <li>
                            {getBoldFormattedText(
                                c('Info')
                                    .t`From there, they can request emergency access to your account by clicking **Request access.**`
                            )}
                        </li>
                        <li>
                            {getBoldFormattedText(
                                c('Info')
                                    .t`Depending on your settings, they may receive access immediately, or after a designated **waiting period.**`
                            )}
                        </li>
                        <li>
                            {getBoldFormattedText(
                                c('Info')
                                    .t`Once access to your account has been granted, they can access your **Recovery** settings and **change your ${ACCOUNT_APP_NAME} password** for you.`
                            )}
                        </li>
                    </ol>
                    <Href
                        href={getKnowledgeBaseUrl('/emergency-access-settings')}
                        key="learn-more-link"
                        className="text-underline color-primary"
                    >
                        {c('Link').t`Learn more`}
                    </Href>
                </div>
                <Button
                    size="large"
                    shape="outline"
                    fullWidth
                    className="mt-6"
                    onClick={() => send({ type: 'decision.skip' })}
                >
                    {c('Action').t`Try another way`}
                </Button>
            </Content>
        </>
    );
};
