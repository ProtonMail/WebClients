import { useRef, useState } from 'react';

import { c } from 'ttag';

import useModalState from '@proton/components/components/modalTwo/useModalState';
import AuthModal from '@proton/components/containers/password/AuthModal';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { queryCheckUsernameAvailability, queryUnlock } from '@proton/shared/lib/api/user';
import { BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { AddressGenerationPayload } from '@proton/shared/lib/keys/setupAddress';
import { ClaimableAddressType } from '@proton/shared/lib/keys/setupAddress';
import noop from '@proton/utils/noop';

import ClaimInternalAddressForm from './ClaimInternalAddressForm';
import GenerateAddressForm from './GenerateAddressForm';
import type { AddressGeneration } from './addressGeneration';

export const getGenerateAddressTitle = () => c('Title').t`Create your ${BRAND_NAME} address`;

export type GenerateAddressSubmitPayload = Omit<AddressGenerationPayload, 'preAuthKTVerify'>;

interface Props {
    onSubmit: (payload: GenerateAddressSubmitPayload) => void;
    /** The address is being created. */
    loading: boolean;
    toAppName: string;
    api: Api;
    data: AddressGeneration;
    /** Shows the username form instead of the offered address. */
    editing: boolean;
    onEdit: () => void;
}

/**
 * Asks for the Proton address: the offered one, or a username. An account without keys and without its password in
 * memory (`ask`) confirms its password first, which needs the private app's user.
 */
const GenerateAddressContent = ({
    onSubmit,
    loading,
    toAppName,
    api,
    data: { externalEmailAddress: externalEmailAddressValue, claimableAddress, availableDomains, setup },
    editing,
    onEdit,
}: Props) => {
    const payloadRef = useRef<{ username: string; domain: string; address: string } | null>(null);
    const errorHandler = useErrorHandler();
    const [checkingUsername, withCheckingUsername] = useLoading();
    const [usernameError, setUsernameError] = useState<string>();
    const payload = payloadRef.current;
    const [unlockModalProps, setUnlockModalOpen, renderUnlockModal] = useModalState();
    const externalEmailAddress = externalEmailAddressValue?.Email ? (
        <strong key="bold">{externalEmailAddressValue?.Email}</strong>
    ) : (
        ''
    );

    const handleSubmit = async (username: string, domain: string) => {
        if (claimableAddress?.type !== ClaimableAddressType.Fixed) {
            try {
                await api(queryCheckUsernameAvailability(`${username}@${domain}`, true));
            } catch (e) {
                const { code, message } = getApiError(e);
                const showsUsernameField = !claimableAddress || editing;
                if (
                    showsUsernameField &&
                    message &&
                    [
                        API_CUSTOM_ERROR_CODES.ALREADY_USED,
                        API_CUSTOM_ERROR_CODES.USERNAME_ALREADY_USED,
                        API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
                    ].includes(code)
                ) {
                    setUsernameError(message);
                } else {
                    errorHandler(e);
                }
                return;
            }
        }

        const payload = {
            username,
            domain,
            address: `${username}@${domain}`,
        };
        payloadRef.current = payload;

        if (setup.mode === 'ask') {
            setUnlockModalOpen(true);
            return;
        }

        onSubmit({
            ...payload,
            setup,
        });
    };

    const submit = (username: string, domain: string) => {
        withCheckingUsername(handleSubmit(username, domain)).catch(noop);
    };

    return (
        <>
            {renderUnlockModal && payload && (
                <AuthModal
                    scope="locked"
                    config={queryUnlock()}
                    {...unlockModalProps}
                    onSuccess={async (result) => {
                        if (result.type === 'srp') {
                            onSubmit({
                                ...payload,
                                setup: {
                                    mode: 'setup',
                                    loginPassword: result.credentials.password,
                                },
                            });
                        } else {
                            setUnlockModalOpen(false);
                        }
                    }}
                    onCancel={() => {
                        setUnlockModalOpen(false);
                    }}
                />
            )}
            <div className="mb-6 text-break color-weak" data-testid="text:generate-internal-address">
                {externalEmailAddress && [
                    c('Info').jt`Your ${BRAND_NAME} Account is associated with ${externalEmailAddress}.`,
                    ' ',
                ]}
                {c('Info').jt`To use ${toAppName}, you need a ${MAIL_APP_NAME} address.`}
            </div>
            {!claimableAddress || editing ? (
                <GenerateAddressForm
                    onSubmit={submit}
                    loading={loading || checkingUsername}
                    defaultUsername={payload?.username}
                    availableDomains={availableDomains}
                    error={usernameError}
                    onChange={() => setUsernameError(undefined)}
                />
            ) : (
                <ClaimInternalAddressForm
                    onSubmit={submit}
                    loading={loading || checkingUsername}
                    domain={claimableAddress.domain}
                    username={claimableAddress.username}
                    onEdit={claimableAddress.type === ClaimableAddressType.Any ? onEdit : undefined}
                />
            )}
        </>
    );
};

export default GenerateAddressContent;
