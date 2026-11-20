import { useCallback, useEffect, useState } from 'react';

export type NativeAutofillStatus = {
    loading: boolean;
    /** MAS build on macOS 14.4+ */
    supported: boolean;
    /** macOS 15+: AutoFill can be turned on from a system prompt */
    canEnableInApp: boolean;
    enabled: boolean;
};

const INITIAL_STATUS: NativeAutofillStatus = { loading: true, supported: false, canEnableInApp: false, enabled: false };

/** AutoFill is toggled outside the app (System Settings or the system
 * prompt), so the status is re-checked whenever the window regains focus. */
export const useNativeAutofillStatus = () => {
    const [status, setStatus] = useState<NativeAutofillStatus>(INITIAL_STATUS);

    const refresh = useCallback(async () => {
        const macos = window.ctxBridge?.macos;
        try {
            if (!(macos && (await macos.isMAS()) && (await macos.isAutofillSupported()))) {
                return setStatus({ ...INITIAL_STATUS, loading: false });
            }

            const [canEnableInApp, enabled] = await Promise.all([
                macos.canEnableAutofillInApp(),
                macos.isAutofillEnabled(),
            ]);

            setStatus({ loading: false, supported: true, canEnableInApp, enabled });
        } catch {
            setStatus((prev) => ({ ...prev, loading: false }));
        }
    }, []);

    useEffect(() => {
        void refresh();
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
    }, []);

    return [status, refresh] as const;
};
