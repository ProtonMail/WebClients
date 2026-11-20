import { type FC, useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { isModalOpen } from '@proton/shared/lib/busy/busy';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';
import { wait } from '@proton/shared/lib/helpers/promise';
import noop from '@proton/utils/noop';

import illustration from '../../assets/native-autofill/native-autofill-discovery.svg';
import { useNativeAutofillStatus } from '../../hooks/useNativeAutofillStatus';
import { SpotlightMessage } from '../../types/worker/spotlight';
import { usePassCore } from '../Core/PassCoreProvider';
import { PassModal } from '../Layout/Modal/PassModal';

/** Suggests turning on native macOS AutoFill once. Only on macOS 15+, where it can be
 * enabled from a system prompt, and never on top of another modal. */
export const NativeAutofillDiscoveryModal: FC = () => {
    const { spotlight, nativeAutofill } = usePassCore();
    const { createNotification } = useNotifications();
    const [status] = useNativeAutofillStatus();
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (status.loading || !status.canEnableInApp || status.enabled) return;
        let cancelled = false;

        void (async () => {
            if (!(await spotlight.check(SpotlightMessage.NATIVE_AUTOFILL_DISCOVERY))) return;
            /** Let asynchronously opening modals (eg: onboarding) mount first */
            await wait(1_500);
            if (!cancelled && !isModalOpen()) setOpen(true);
        })().catch(noop);

        return () => {
            cancelled = true;
        };
    }, [status.loading]);

    if (!open) return null;

    const close = () => {
        setOpen(false);
        void spotlight.acknowledge(SpotlightMessage.NATIVE_AUTOFILL_DISCOVERY);
    };

    const onEnable = async () => {
        close();
        const macos = window.ctxBridge?.macos;
        await macos?.enableAutofill().catch(noop);
        nativeAutofill?.sync();
        /** The system prompt can be declined, so only confirm once it is actually on */
        if (await macos?.isAutofillEnabled().catch(() => false)) {
            createNotification({ text: c('Info').t`${PASS_APP_NAME} AutoFill is enabled.` });
        }
    };

    return (
        <PassModal className="overflow-auto" size="small" open onClose={close}>
            <ModalTwoHeader
                title={c('Title').t`AutoFill your apps with ${PASS_APP_NAME}`}
                titleClassName="text-center"
                subline={
                    <div className="flex items-center justify-center gap-5 mt-2">
                        <img
                            className="mt-2 rounded-lg pointer-events-none user-select-none w-full max-w-full"
                            src={illustration}
                            alt=""
                        />
                        <span className="text-weak text-center w-full">
                            {c('Info')
                                .t`Fill your logins, passkeys and 2FA codes in Safari and desktop apps through the native macOS AutoFill.`}
                        </span>
                    </div>
                }
            />

            <ModalTwoFooter className="flex flex-column items-stretch text-center gap-1">
                <Button color="norm" shape="solid" size="large" fullWidth onClick={onEnable} pill>
                    {c('Action').t`Enable macOS AutoFill`}
                </Button>
                <Button color="weak" shape="solid" size="large" onClick={close} pill>
                    {c('Action').t`Not now`}
                </Button>
            </ModalTwoFooter>
        </PassModal>
    );
};
