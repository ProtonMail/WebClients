import { useCallback } from 'react';

import type { PublicKeyReference } from '@protontech/crypto';
import { c } from 'ttag';

import type { WasmInviteNotificationType } from '@proton/andromeda';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useModalStateWithData } from '@proton/components/components/modalTwo/useModalState';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { WALLET_APP_NAME } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { canonicalizeEmailByGuess, validateEmailAddress } from '@proton/shared/lib/helpers/email';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';
import { MAX_RECIPIENTS_PER_TRANSACTIONS } from '@proton/wallet/constants/settings';
import { useWalletApiClients } from '@proton/wallet/contexts/ExtendedApiContext';
import { useBitcoinNetwork } from '@proton/wallet/store/hooks/useBitcoinNetwork';

import { useGetRecipientVerifiedAddressKey } from '../../../hooks/useGetRecipientVerifiedAddressKey';
import type { TxBuilderHelper } from '../../../hooks/useTxBuilder';
import { isUndefined, isValidBitcoinAddress } from '../../../utils';
import type { useEmailAndBtcAddressesMaps } from '../useEmailAndBtcAddressesMaps';
import { InvalidRecipientErrorCode } from '../useEmailAndBtcAddressesMaps';

interface Props {
    recipientHelpers: ReturnType<typeof useEmailAndBtcAddressesMaps>;
    txBuilderHelpers: TxBuilderHelper;
}

// Only these codes describe the recipient (see the Slim-API wallet email lookup). A rate limit, a server or network
// failure, or a failed key lookup must not mark them invalid.
const RECIPIENT_ERROR_CODES: (number | undefined)[] = [
    API_CUSTOM_ERROR_CODES.INVALID_REQUIREMENT,
    API_CUSTOM_ERROR_CODES.INVALID_VALUE,
    API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
    API_CUSTOM_ERROR_CODES.BANNED,
];

export interface WalletNotFoundModalData {
    email: string;
    textContent: string;
    error: InvalidRecipientErrorCode;
    type: WasmInviteNotificationType;
}

export const useRecipientsSelectionStep = ({ recipientHelpers, txBuilderHelpers }: Props) => {
    const {
        recipientEmailMap,
        addValidRecipient,
        addInvalidRecipient,
        removeRecipient,
        exists,
        addRecipientWithSentInvite,
    } = recipientHelpers;

    const { updateTxBuilder, txBuilder } = txBuilderHelpers;

    const getRecipientVerifiedAddressKey = useGetRecipientVerifiedAddressKey();

    const [walletNotFoundModal, setWalletNotFoundModal] = useModalStateWithData<WalletNotFoundModalData>();
    const [inviteSentConfirmModal, setInviteSentConfirmModal] = useModalStateWithData<{ email: string }>();

    const [network] = useBitcoinNetwork();
    const walletApi = useWalletApiClients();

    const { createNotification } = useNotifications();

    const safeAddRecipient = useCallback(
        (recipientOrBitcoinAddress: Recipient, btcAddress: string, addressKey?: PublicKeyReference) => {
            if (!exists(recipientOrBitcoinAddress)) {
                addValidRecipient(recipientOrBitcoinAddress, btcAddress, addressKey);
                updateTxBuilder((txBuilder) => txBuilder.addRecipient(btcAddress));
            }
        },
        [addValidRecipient, exists, updateTxBuilder]
    );

    const handleAddRecipients = useCallback(
        async (recipientOrBitcoinAddresses: Recipient[]) => {
            if (isUndefined(network)) {
                return;
            }

            const remainingSlot = Math.max(
                MAX_RECIPIENTS_PER_TRANSACTIONS - Object.values(recipientEmailMap).length,
                0
            );

            for (const recipientOrBitcoinAddress of recipientOrBitcoinAddresses.slice(0, remainingSlot)) {
                if (validateEmailAddress(recipientOrBitcoinAddress.Address)) {
                    try {
                        const bitcoinAddress = await walletApi.email_integration.lookupBitcoinAddress(
                            recipientOrBitcoinAddress.Address
                        );

                        const btcAddress = bitcoinAddress.Data.BitcoinAddress;
                        const btcAddressSignature = bitcoinAddress.Data.BitcoinAddressSignature;

                        if (!btcAddress) {
                            addInvalidRecipient(
                                recipientOrBitcoinAddress,
                                InvalidRecipientErrorCode.NoAddressSetOnBitcoinAddress
                            );
                            continue;
                        }

                        if (!btcAddressSignature) {
                            addInvalidRecipient(
                                recipientOrBitcoinAddress,
                                InvalidRecipientErrorCode.NoSignatureSetOnBitcoinAddress
                            );
                            continue;
                        }

                        // Bitcoin address signature verification
                        const addressKey = await getRecipientVerifiedAddressKey(recipientOrBitcoinAddress.Address, {
                            btcAddress,
                            btcAddressSignature,
                        });

                        if (!addressKey) {
                            addInvalidRecipient(
                                recipientOrBitcoinAddress,
                                InvalidRecipientErrorCode.BitcoinAddressSignatureCouldNotBeVerified
                            );
                        } else {
                            safeAddRecipient(recipientOrBitcoinAddress, btcAddress, addressKey);
                        }
                    } catch (error: any) {
                        const code = error?.code as number | undefined;

                        if (!RECIPIENT_ERROR_CODES.includes(code)) {
                            createNotification({
                                type: 'error',
                                text:
                                    (typeof error?.error === 'string' && error.error) ||
                                    getApiErrorMessage(error) ||
                                    c('Info').t`Servers are unreachable. Please try again in a few minutes`,
                            });
                            continue;
                        }

                        if (code === API_CUSTOM_ERROR_CODES.BANNED) {
                            createNotification({ text: error.error, type: 'error' });
                            return;
                        }

                        if (code === API_CUSTOM_ERROR_CODES.INVALID_REQUIREMENT) {
                            return addInvalidRecipient(
                                recipientOrBitcoinAddress,
                                InvalidRecipientErrorCode.NoBitcoinAddressAvailable
                            );
                        }

                        const [errorCode, type, textContent] =
                            code === API_CUSTOM_ERROR_CODES.INVALID_VALUE
                                ? ([
                                      InvalidRecipientErrorCode.CouldNotFindProtonWallet,
                                      'Newcomer',
                                      c('Bitcoin send')
                                          .t`This email is not using a ${WALLET_APP_NAME} yet. Invite them to create their own wallet for easier transactions.`,
                                  ] as const)
                                : ([
                                      InvalidRecipientErrorCode.CouldNotFindBitcoinAddressLinkedToEmail,
                                      'EmailIntegration',
                                      c('Bitcoin send')
                                          .t`This user may not have a ${WALLET_APP_NAME} integrated with their email yet. Send them an email to tell them you would like to send them bitcoin.`,
                                  ] as const);

                        setWalletNotFoundModal({
                            email: recipientOrBitcoinAddress.Address,
                            textContent,
                            error: errorCode,
                            type,
                        });

                        addInvalidRecipient(recipientOrBitcoinAddress, errorCode);
                    }
                } else if (isValidBitcoinAddress(recipientOrBitcoinAddress.Address, network)) {
                    safeAddRecipient(recipientOrBitcoinAddress, recipientOrBitcoinAddress.Address);
                } else {
                    addInvalidRecipient(recipientOrBitcoinAddress, InvalidRecipientErrorCode.InvalidAddress);
                }
            }
        },
        [
            addInvalidRecipient,
            createNotification,
            getRecipientVerifiedAddressKey,
            network,
            recipientEmailMap,
            safeAddRecipient,
            setWalletNotFoundModal,
            walletApi.email_integration,
        ]
    );

    const handleRemoveRecipient = useCallback(
        (recipient: Recipient) => {
            const recipientToRemove = recipientEmailMap[canonicalizeEmailByGuess(recipient.Address)];
            const indexToRemove = txBuilder
                .getRecipients()
                .findIndex((r) => r[1] === recipientToRemove?.btcAddress.value);

            updateTxBuilder((txBuilder) => txBuilder.removeRecipient(indexToRemove));
            removeRecipient(recipient);
        },
        [recipientEmailMap, removeRecipient, txBuilder, updateTxBuilder]
    );

    const handleSendEmailInvite = useCallback(
        async (email: string, inviterAddressID: string) => {
            const type =
                walletNotFoundModal.data?.error === InvalidRecipientErrorCode.CouldNotFindProtonWallet
                    ? 'newcomer'
                    : 'bve';

            try {
                if (type === 'bve') {
                    await walletApi.invite.sendEmailIntegrationInvite(email, inviterAddressID);
                } else {
                    await walletApi.invite.sendNewcomerInvite(email, inviterAddressID);
                }

                walletNotFoundModal.onClose();
                setInviteSentConfirmModal({ email });

                addRecipientWithSentInvite(email);
                createNotification({ text: c('Bitcoin send').t`Invitation sent to the recipient` });
            } catch (error: any) {
                createNotification({
                    text:
                        error?.error ??
                        c('Bitcoin send')
                            .t`Invitation could not be sent to recipient. Please check details and try again.`,
                });
            }
        },
        [
            addRecipientWithSentInvite,
            createNotification,
            setInviteSentConfirmModal,
            walletApi.invite,
            walletNotFoundModal,
        ]
    );

    return {
        inviteSentConfirmModal,
        walletNotFoundModal,
        setWalletNotFoundModal,
        handleAddRecipients,
        handleRemoveRecipient,
        handleSendEmailInvite,
    };
};
