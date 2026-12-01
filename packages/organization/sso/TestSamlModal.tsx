import { type ReactNode, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useConfig } from '@proton/app-context/useConfig';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { auth, createSession, getInfo, revoke } from '@proton/shared/lib/api/auth';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getAuthAPI } from '@proton/shared/lib/api/helpers/customConfig';
import type {
    AuthResponse,
    RefreshSessionResponse,
    SSOInfoResponse,
} from '@proton/shared/lib/authentication/interface';
import { ExternalSSOError, handleExternalSSOLogin } from '@proton/shared/lib/authentication/ssoExternalLogin';
import { APPS } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import { getVpnAccountUrl } from '@proton/shared/lib/helpers/url';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_STATE } from '@proton/shared/lib/interfaces/Domain';
import noop from '@proton/utils/noop';

import successSvg from './cloud-lock-check.svg';
import errorSvg from './cloud-lock-cross.svg';

type State =
    | {
          type: 'success';
      }
    | {
          type: 'error';
          error: any;
          code?: number;
          extra?: string;
      }
    | {
          type: 'loading';
      }
    | {
          type: 'init';
      };

interface Props extends ModalProps {
    domain: Domain;
}

const handleTestSaml = async ({
    email,
    api,
    abortController,
    finalRedirectBaseUrl,
}: {
    email: string;
    api: Api;
    abortController: AbortController;
    finalRedirectBaseUrl?: string;
}): Promise<State> => {
    const { UID, AccessToken } = await api<RefreshSessionResponse>(createSession());

    const authApi = getAuthAPI(UID, AccessToken, api);

    const handleCleanup = () => {
        authApi(revoke()).catch(noop);
    };

    try {
        abortController.signal.addEventListener('abort', handleCleanup);
        const ssoInfoResponse = await authApi<SSOInfoResponse>(
            getInfo({ username: email, intent: 'SSO', isTesting: true })
        );
        const { token } = await handleExternalSSOLogin({
            signal: abortController.signal,
            token: ssoInfoResponse.SSOChallengeToken,
            finalRedirectBaseUrl,
        });
        await authApi<AuthResponse>(auth({ SSOResponseToken: token }, false));
        return { type: 'success' };
    } catch (error) {
        if (error instanceof ExternalSSOError) {
            return { type: 'error', error };
        }
        const apiError = getApiError(error);
        if (apiError.message) {
            return { type: 'error', error, code: apiError.code, extra: apiError.message };
        }
        throw error;
    } finally {
        abortController.signal.removeEventListener('abort', handleCleanup);
        handleCleanup();
    }
};

const initialState = { type: 'init' } as const;

const WrapError = ({ children }: { children: ReactNode }) => {
    return (
        <div>
            <div className="text-semibold">{c('saml: Info').t`Details`}</div>
            <div className="rounded border bg-weak p-2 text-break">{children}</div>
        </div>
    );
};

const TestSamlModal = ({ domain, onClose, ...rest }: Props) => {
    const silentApi = useSilentApi();
    const [username, setUsername] = useState('');
    const { validator, onFormSubmit } = useFormErrors();
    const abortRef = useRef<AbortController | null>(null);
    const handleError = useErrorHandler();
    const [state, setState] = useState<State>(initialState);
    const { APP_NAME } = useConfig();

    const formId = 'auth-form-test';
    const domainName = domain.DomainName;
    const email = `${username}@${domainName}`;
    // The API only resolves SSO for domains whose ownership is verified, so testing an unverified domain always fails
    const isDomainVerified = domain.State !== DOMAIN_STATE.DOMAIN_STATE_DEFAULT;

    useEffect(() => {
        return () => {
            abortRef.current?.abort();
        };
    }, []);

    return (
        <ModalTwo onClose={onClose} size="small" {...rest}>
            <ModalTwoHeader
                title={(() => {
                    if (state.type === 'success') {
                        return c('saml: Title').t`It works!`;
                    }
                    if (state.type === 'error') {
                        return c('saml: Error').t`Something went wrong`;
                    }
                    if (state.type === 'loading') {
                        return c('saml: Title').t`Testing SAML configuration`;
                    }
                    return c('saml: Title').t`Test SAML configuration`;
                })()}
            />
            <ModalTwoContent>
                {(() => {
                    if (state.type === 'success') {
                        return (
                            <div className="flex flex-column gap-4">
                                <div className="text-center">
                                    <img src={successSvg} alt="" />
                                </div>
                                <div>
                                    {c('saml: Info')
                                        .t`We received a valid SAML response from your identity provider. SSO is enabled for your organization.`}
                                </div>
                            </div>
                        );
                    }

                    if (state.type === 'error') {
                        return (
                            <div className="flex flex-column gap-4">
                                <div className="text-center">
                                    <img src={errorSvg} alt="" />
                                </div>
                                <div>{c('saml: Info').t`An error occurred while testing your SSO configuration.`}</div>
                                {(() => {
                                    if (state.error instanceof ExternalSSOError) {
                                        return (
                                            <WrapError>
                                                {c('saml: Error').t`Sign in wasn't successfully completed.`}
                                            </WrapError>
                                        );
                                    }
                                    if (state.code === API_CUSTOM_ERROR_CODES.AUTH_SWITCH_TO_SRP) {
                                        // Returned when no enabled SSO configuration can be resolved for the email: the domain
                                        // ownership is no longer verified, or SSO was disabled because the plan lost it
                                        return (
                                            <WrapError>
                                                {getBoldFormattedText(
                                                    c('saml: Error')
                                                        .t`Sign in with SSO is not available for **${email}**. Make sure the ownership of **${domainName}** is still verified and your plan includes SSO, then try again.`
                                                )}
                                            </WrapError>
                                        );
                                    }
                                    if (state.extra) {
                                        return <WrapError>{state.extra}</WrapError>;
                                    }
                                    return null;
                                })()}
                            </div>
                        );
                    }

                    if (state.type === 'loading') {
                        return (
                            <>
                                <div className="mb-4 flex gap-2 flex-nowrap items-center">
                                    <CircleLoader />
                                    {c('saml: Info').t`Test in progress...`}
                                </div>
                                <div>{c('saml: Info')
                                    .t`We’re testing your configuration to ensure SSO is working.`}</div>
                            </>
                        );
                    }

                    if (!isDomainVerified) {
                        return (
                            <div>
                                {getBoldFormattedText(
                                    c('saml: Info')
                                        .t`To test your SAML configuration, you must verify ownership of the domain **${domainName}**. This verification can take up to one hour.`
                                )}
                            </div>
                        );
                    }

                    return (
                        <form
                            id={formId}
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (!onFormSubmit(event.currentTarget)) {
                                    return;
                                }

                                const run = async () => {
                                    const abortController = new AbortController();

                                    try {
                                        setState({ type: 'loading' });

                                        abortRef.current?.abort();
                                        abortRef.current = abortController;

                                        const result = await handleTestSaml({
                                            email,
                                            api: silentApi,
                                            abortController,
                                            finalRedirectBaseUrl:
                                                APP_NAME === APPS.PROTONVPN_SETTINGS ? getVpnAccountUrl() : undefined,
                                        });
                                        setState(result);
                                    } catch (error) {
                                        handleError(error);
                                        setState(initialState);
                                    } finally {
                                        abortController.abort();
                                    }
                                };

                                void run();
                            }}
                        >
                            <div className="color-weak mb-4">
                                {getBoldFormattedText(
                                    c('saml: Info')
                                        .t`Enter the email address of a user provided by your identity provider for **${domainName}**`
                                )}
                            </div>
                            <InputFieldTwo
                                autoFocus
                                id="username"
                                label={c('saml: Label').t`Email`}
                                error={validator([requiredValidator(username)])}
                                autoComplete="username"
                                value={username}
                                onValue={setUsername}
                                suffix={`@${domainName}`}
                            />
                        </form>
                    );
                })()}
            </ModalTwoContent>
            <ModalTwoFooter>
                {(() => {
                    if (state.type === 'error') {
                        return (
                            <>
                                <div></div>
                                <Button onClick={onClose}>{c('Action').t`Close`}</Button>
                            </>
                        );
                    }
                    if (state.type === 'success') {
                        return (
                            <>
                                <div></div>
                                <Button color="norm" onClick={onClose}>
                                    {c('Action').t`Done`}
                                </Button>
                            </>
                        );
                    }
                    if (state.type === 'init' && !isDomainVerified) {
                        return (
                            <>
                                <div></div>
                                <Button onClick={onClose}>{c('Action').t`Close`}</Button>
                            </>
                        );
                    }
                    if (state.type === 'init') {
                        return (
                            <>
                                <Button onClick={onClose}>{c('saml: Action').t`Cancel`}</Button>
                                <Button color="norm" type="submit" form={formId}>
                                    {c('Action').t`Test`}
                                </Button>
                            </>
                        );
                    }
                })()}
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default TestSamlModal;
