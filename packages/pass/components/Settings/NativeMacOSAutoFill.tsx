import { type FC, useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import { IcCrossCircleFilled } from '@proton/icons/icons/IcCrossCircleFilled';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import { SettingsPanel } from './SettingsPanel';

type AutoFillState = {
    loading: boolean;
    supported: boolean;
    canEnableInApp: boolean;
    enabled: boolean;
    enabling: boolean;
};

export const NativeMacOSAutofill: FC = () => {
    const macos = window.ctxBridge?.macos;

    const { createNotification } = useNotifications();
    const [state, setState] = useState<AutoFillState>({
        loading: true,
        supported: false,
        canEnableInApp: false,
        enabled: false,
        enabling: false,
    });

    useEffect(() => {
        void (async () => {
            try {
                if (!(macos && (await macos.isMAS()) && (await macos.isAutofillSupported()))) {
                    setState((prev) => ({ ...prev, loading: false }));
                    return;
                }

                const [canEnableInApp, enabled] = await Promise.all([
                    macos.canEnableAutofillInApp(),
                    macos.isAutofillEnabled(),
                ]);
                setState({ loading: false, supported: true, canEnableInApp, enabled, enabling: false });
            } catch {
                setState((prev) => ({ ...prev, loading: false }));
            }
        })();
    }, []);

    if (state.loading || !state.supported || !macos) return null;

    const handleEnable = async () => {
        setState((prev) => ({ ...prev, enabling: true }));
        try {
            await macos.enableAutofill();
            const enabled = await macos.isAutofillEnabled();
            setState((prev) => ({ ...prev, enabled, enabling: false }));
        } catch {
            createNotification({ type: 'error', text: c('Error').t`Failed to enable AutoFill. Please try again.` });
            setState((prev) => ({ ...prev, enabling: false }));
        }
    };

    return (
        <SettingsPanel title={c('Label').t`AutoFill`}>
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
                                    ? c('Info').t`${PASS_APP_NAME} AutoFill is enabled.`
                                    : c('Info').t`${PASS_APP_NAME} AutoFill is disabled.`}
                            </span>
                        </div>
                        {!state.enabled && (
                            <Button
                                color="norm"
                                shape="outline"
                                disabled={state.enabling}
                                loading={state.enabling}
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
