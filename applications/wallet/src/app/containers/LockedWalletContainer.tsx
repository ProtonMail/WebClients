import { useMemo } from 'react';
import { Redirect, useParams } from 'react-router-dom';

import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { IcPassTrash } from '@proton/icons/icons/IcPassTrash';

import { CoreButton } from '../atoms';
import { WalletDeletionModal } from '../components/WalletDeletionModal';
import { useBitcoinBlockchainContext } from '../contexts';

export const LockedWalletContainer = () => {
    const { walletId } = useParams<{ walletId: string }>();

    const [walletDeletionModalState, setWalletDeletionModalState] = useModalState();

    const { apiWalletsData } = useBitcoinBlockchainContext();

    const wallet = useMemo(
        () => apiWalletsData?.find(({ Wallet }) => Wallet.ID === walletId),
        [walletId, apiWalletsData]
    );

    if (!apiWalletsData) {
        return <CircleLoader />;
    }

    if (!wallet) {
        return <Redirect to={'/'} />;
    }

    // TODO: add a reactivation modal similar to calendar's one
    if (!wallet.IsNotDecryptable) {
        return <Redirect to={`/wallets/${wallet.Wallet.ID}`} />;
    }

    return (
        <>
            <div className="flex flex-row w-full min-h-full flex-nowrap">
                <div className="flex flex-column flex-1 p-8 pt-0 flex-nowrap grow">
                    <div className="flex flex-row m-4 items-center">
                        <h1 className="mr-4 text-semibold">{wallet.Wallet.Name}</h1>

                        <CoreButton
                            icon
                            size="medium"
                            shape="ghost"
                            color="weak"
                            className="ml-2 rounded-full bg-weak"
                            onClick={() => {
                                setWalletDeletionModalState(true);
                            }}
                        >
                            <IcPassTrash className="color-hint" alt={c('Action').t`Delete`} size={5} />
                        </CoreButton>
                    </div>

                    <Banner variant="warning-outline">{c('Wallet setup')
                        .t`This wallet is not decryptable anymore. To get it decryptable again, you need to recover the keys used during its creation in your account. Else you can also remove it to free one wallet space.`}</Banner>

                    <WalletDeletionModal wallet={wallet} {...walletDeletionModalState} />
                </div>
            </div>
        </>
    );
};
