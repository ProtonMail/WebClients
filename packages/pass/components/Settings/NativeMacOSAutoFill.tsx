import { type FC, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import { IcCrossCircleFilled } from '@proton/icons/icons/IcCrossCircleFilled';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import { useNativeAutofillStatus } from '../../hooks/useNativeAutofillStatus';
import { usePassCore } from '../Core/PassCoreProvider';
import { SettingsPanel } from './SettingsPanel';

export const NativeMacOSAutofill: FC = () => {
    const macos = window.ctxBridge?.macos;
    const { nativeAutofill } = usePassCore();
    const { createNotification } = useNotifications();
    const [state, refresh] = useNativeAutofillStatus();
    const [enabling, setEnabling] = useState(false);

    if (state.loading || !state.supported || !macos) return null;

    const handleEnable = async () => {
        setEnabling(true);
        try {
            await macos.enableAutofill();
            await refresh();
            nativeAutofill?.sync();
            /** The system prompt can be declined, so only confirm once it is actually on */
            if (await macos.isAutofillEnabled().catch(() => false)) {
                createNotification({ text: c('Info').t`Native macOS autofill is enabled.` });
            }
        } catch {
            createNotification({
                type: 'error',
                text: c('Error').t`Failed to enable native macOS autofill. Please try again.`,
            });
        } finally {
            setEnabling(false);
        }
    };

    return (
        <SettingsPanel title={c('Label').t`Native macOS autofill`}>
            {state.canEnableInApp ? (
                <div className="flex gap-2 flex-row items-start">
                    {state.enabled ? (
                        <IcCheckmarkCircleFilled className="shrink-0 mt-0.5 color-success" />
                    ) : (
                        <IcCrossCircleFilled className="shrink-0 mt-0.5 color-warning" />
                    )}
                    <div className="flex-1 flex gap-3 items-start">
                        <div className="flex-1">
                            <span className={clsx('block', state.enabled ? 'color-success' : '')}>
                                {state.enabled
                                    ? c('Info').t`Native macOS autofill is enabled.`
                                    : c('Info').t`Native macOS autofill is disabled.`}
                            </span>
                        </div>
                        {!state.enabled && (
                            <Button
                                color="norm"
                                shape="outline"
                                disabled={enabling}
                                loading={enabling}
                                onClick={handleEnable}
                            >
                                {c('Action').t`Enable`}
                            </Button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="flex gap-3 items-start">
                    <span className="flex-1 block color-weak text-sm">
                        {c('Info')
                            .t`To use ${PASS_APP_NAME} for AutoFill, go to System Settings → General → AutoFill & Passwords and select ${PASS_APP_NAME}.`}
                    </span>
                    <Button color="norm" shape="outline" onClick={() => macos.openSystemSettings()}>
                        {c('Action').t`Open Settings`}
                    </Button>
                </div>
            )}
        </SettingsPanel>
    );
};
