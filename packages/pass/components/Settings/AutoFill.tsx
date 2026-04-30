import { type FC, useEffect, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Icon from '@proton/components/components/icon/Icon';
import useNotifications from '@proton/components/hooks/useNotifications';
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

export const AutoFill: FC = () => {
    const { createNotification } = useNotifications();
    const [state, setState] = useState<AutoFillState>({
        loading: true,
        supported: false,
        canEnableInApp: false,
        enabled: false,
        enabling: false,
    });

    useEffect(() => {
        const load = async () => {
            try {
                const mas = (await window.ctxBridge?.nativeMacOsIsMAS()) ?? false;
                if (!mas) {
                    setState((prev) => ({ ...prev, loading: false }));
                    return;
                }
                const supported = (await window.ctxBridge?.nativeMacOsIsAutofillSupported()) ?? false;
                if (!supported) {
                    setState((prev) => ({ ...prev, loading: false }));
                    return;
                }
                const [canEnableInApp, enabled] = await Promise.all([
                    window.ctxBridge?.nativeMacOsCanEnableAutofillInApp() ?? false,
                    window.ctxBridge?.nativeMacOsIsAutofillEnabled() ?? false,
                ]);
                setState({ loading: false, supported, canEnableInApp, enabled, enabling: false });
            } catch {
                setState((prev) => ({ ...prev, loading: false }));
            }
        };
        void load();
    }, []);

    const handleEnable = async () => {
        setState((prev) => ({ ...prev, enabling: true }));
        try {
            await window.ctxBridge?.nativeMacOsEnableAutofill();
            const enabled = (await window.ctxBridge?.nativeMacOsIsAutofillEnabled()) ?? false;
            setState((prev) => ({ ...prev, enabled, enabling: false }));
        } catch {
            createNotification({ type: 'error', text: c('Error').t`Failed to enable AutoFill. Please try again.` });
            setState((prev) => ({ ...prev, enabling: false }));
        }
    };

    if (state.loading || !state.supported) return null;

    return (
        <SettingsPanel title={c('Label').t`AutoFill`}>
            {state.canEnableInApp ? (
                <div className="flex gap-2 flex-row items-start">
                    <Icon
                        name={state.enabled ? 'checkmark-circle-filled' : 'cross-circle-filled'}
                        className={clsx('shrink-0 mt-0.5', state.enabled ? 'color-success' : 'color-warning')}
                    />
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
                    <Button
                        color="norm"
                        shape="outline"
                        onClick={() => window.ctxBridge?.nativeMacOsOpenSystemSettings()}
                    >
                        {c('Action').t`Open Settings`}
                    </Button>
                </div>
            )}
        </SettingsPanel>
    );
};
