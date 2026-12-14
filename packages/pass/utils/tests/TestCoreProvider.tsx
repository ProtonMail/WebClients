import type { FC, PropsWithChildren } from 'react';

import { getProtonConfig } from '@proton/shared/lib/interfaces/config';
import noop from '@proton/utils/noop';

import type { PassCoreProviderProps } from '../../components/Core/PassCoreContext';
import { PassCoreProvider } from '../../components/Core/PassCoreProvider';
import type { PassThemeOption } from '../../components/Layout/Theme/types';
import { PASS_DEFAULT_THEME } from '../../constants';
import type { MonitorService } from '../../lib/monitor/service';
import type { ConnectivityService } from '../../lib/network/connectivity.service';
import { generateTOTPCode } from '../../lib/otp/otp';
import { createRustWorkerProxy } from '../../lib/rust/worker/proxy';
import type { RustWorkerService } from '../../lib/rust/worker/types';
import type { SettingsService } from '../../lib/settings/service';
import type { SpotlightProxy } from '../../lib/spotlight/service';
import { createObservableState } from '../pubsub/state';

export type TestCoreOverrides = Partial<PassCoreProviderProps>;

/** Resolves to the real rust WASM module through `lib/rust/worker/__mocks__/proxy` */
const core = createRustWorkerProxy({} as RustWorkerService);

export const TestCoreProvider: FC<PropsWithChildren<{ overrides?: TestCoreOverrides }>> = ({ overrides, children }) => {
    const config = getProtonConfig();
    const theme = { ...createObservableState<PassThemeOption>(PASS_DEFAULT_THEME), sync: noop };

    return (
        <PassCoreProvider
            connectivity={{} as ConnectivityService}
            config={config}
            endpoint="web"
            i18n={{} as any}
            theme={theme}
            core={core}
            monitor={{} as MonitorService}
            settings={{} as SettingsService}
            spotlight={{} as SpotlightProxy}
            generateOTP={(payload) => (payload.type === 'uri' ? generateTOTPCode(core, payload.totpUri) : null)}
            getDomainImage={async () => undefined}
            getLogs={async () => []}
            onLink={noop}
            onTelemetry={noop}
            onB2BEvent={async () => false}
            openSettings={noop}
            writeToClipboard={async () => false}
            {...overrides}
        >
            {children}
        </PassCoreProvider>
    );
};
