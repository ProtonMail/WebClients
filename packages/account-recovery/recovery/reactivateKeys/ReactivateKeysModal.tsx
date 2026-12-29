import { useState } from 'react';

import { c } from 'ttag';

import { OutgoingDelegatedAccessProvider } from '@proton/account/delegatedAccess/shared/OutgoingDelegatedAccessProvider';
import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { Tabs } from '@proton/atoms/Tabs/Tabs';
import { pick } from '@proton/shared/lib/helpers/object';
import { getInitialStates } from '@proton/shared/lib/keys/getInactiveKeys';
import type {
    KeyReactivationRequest,
    KeyReactivationRequestState,
} from '@proton/shared/lib/keys/reactivation/interface';

import type { ReactivateKeysContentProps } from './interface';
import { useReactivateKeysForms } from './useReactivateKeysForms';

interface Props extends ModalProps, Pick<ReactivateKeysContentProps, 'entryPoint'> {
    keyReactivationRequests: KeyReactivationRequest[];
}

const InnerReactivateKeysModal = ({ keyReactivationRequests, entryPoint, ...rest }: Props) => {
    const [keyReactivationStates] = useState<KeyReactivationRequestState[]>(() =>
        getInitialStates(keyReactivationRequests)
    );
    const [loading, setLoading] = useState(false);

    const sharedProps: ReactivateKeysContentProps = {
        keyReactivationStates,
        entryPoint,
        onLoading: setLoading,
        loading,
        onClose: rest.onClose,
    };

    const { forms, form, formIdx, onFormIdxChange } = useReactivateKeysForms(sharedProps);

    return (
        <Modal size="medium" {...rest}>
            <ModalHeader title={c('Title').t`Recover data`} />
            <ModalContent>
                <p className="mt-0">
                    {c('Info')
                        .t`To decrypt and view your locked data after a password reset, select a recovery method.`}
                </p>
                <Tabs
                    value={formIdx}
                    tabs={forms.map((value) => pick(value, ['title', 'content']))}
                    onChange={(value) => {
                        // Prevent switching tabs while processing
                        if (loading) {
                            return;
                        }
                        onFormIdxChange(value);
                    }}
                />
            </ModalContent>
            <ModalFooter>
                <Button onClick={rest.onClose} disabled={loading}>{c('Action').t`Cancel`}</Button>
                <Button type="submit" color="norm" loading={loading} form={form.id}>
                    {form.cta ?? c('Action').t`Recover data`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

const ReactivateKeysModal = (props: Props) => {
    return (
        <OutgoingDelegatedAccessProvider>
            <InnerReactivateKeysModal {...props} />
        </OutgoingDelegatedAccessProvider>
    );
};

export default ReactivateKeysModal;
