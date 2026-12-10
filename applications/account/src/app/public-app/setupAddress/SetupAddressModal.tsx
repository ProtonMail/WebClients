import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { setupExternalUserForProton } from '@proton/account/addresses/actions';
import { useUser } from '@proton/account/user/hooks';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalHeader from '@proton/components/components/modalTwo/ModalHeader';
import useAuthentication from '@proton/components/hooks/useAuthentication';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getToAppName } from '@proton/shared/lib/authentication/apps';
import { type APP_NAMES, BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getRequiresProtonAddressFromAdmin } from '@proton/shared/lib/keys/setupAddress';

import GenerateAddressContent, { getGenerateAddressTitle } from './GenerateAddressContent';
import GenerateAddressSkeleton from './GenerateAddressSkeleton';
import { type AddressGeneration, getAddressGenerationSetup } from './addressGeneration';

interface Props extends ModalProps {
    /** The app the address is for. */
    app: APP_NAMES;
    /** The address was created; closing is only for leaving without it. */
    onSuccess: () => void;
}

/** Creates the Proton address the app needs, from the account's settings. */
const SetupAddressModal = ({ app, onSuccess, ...rest }: Props) => {
    const [user] = useUser();
    const api = useSilentApi();
    const authentication = useAuthentication();
    const dispatch = useDispatch();
    const errorHandler = useErrorHandler();
    const [generation, setGeneration] = useState<AddressGeneration>();
    const [editing, setEditing] = useState(false);
    const [loading, withLoading] = useLoading();
    const toAppName = getToAppName(app);
    // Before the form, which the API would refuse to such an account
    const requiresAdmin = getRequiresProtonAddressFromAdmin(app, user);

    useEffect(() => {
        if (requiresAdmin) {
            return;
        }
        getAddressGenerationSetup({ user, api, loginPassword: undefined, keyPassword: authentication.getPassword() })
            .then(setGeneration)
            .catch((error) => {
                errorHandler(error);
                rest.onClose?.();
            });
    }, []);

    if (requiresAdmin) {
        return (
            <Modal {...rest}>
                <ModalHeader title={c('Title').t`You need a ${BRAND_NAME} address`} />
                <ModalContent>
                    {c('Info')
                        .t`To use ${toAppName}, you need a ${MAIL_APP_NAME} address. An administrator of your organization can create one for you.`}
                </ModalContent>
                <ModalFooter>
                    <Button className="ml-auto" color="norm" onClick={rest.onClose}>{c('Action').t`Close`}</Button>
                </ModalFooter>
            </Modal>
        );
    }

    return (
        <Modal {...rest}>
            <ModalHeader title={getGenerateAddressTitle()} />
            <ModalContent className="mb-8">
                {generation ? (
                    <GenerateAddressContent
                        api={api}
                        toAppName={toAppName}
                        data={generation}
                        editing={editing}
                        onEdit={() => setEditing(true)}
                        loading={loading}
                        onSubmit={(payload) => {
                            void withLoading(async () => {
                                try {
                                    await dispatch(setupExternalUserForProton({ payload, app }));
                                } catch (error) {
                                    errorHandler(error);
                                    return;
                                }
                                onSuccess();
                            });
                        }}
                    />
                ) : (
                    <GenerateAddressSkeleton />
                )}
            </ModalContent>
        </Modal>
    );
};

export default SetupAddressModal;
