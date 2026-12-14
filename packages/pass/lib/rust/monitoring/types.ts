import type { Maybe } from '../../../types/utils';
import type { ClientEndpoint } from '../../../types/worker/runtime';

/** `worker-script` is a worker script that failed to load or run. `panic` is
 * the module running but a rust function aborting. `timeout` is
 * a worker that stopped answering after loading. `unknown` is the discovery
 * channel for load failures we haven't enumerated yet. */
export type WasmCategory =
    | 'unsupported'
    | 'csp-blocked'
    | 'chrome-bfe'
    | 'network'
    | 'compile'
    | 'oom'
    | 'worker-spawn'
    | 'worker-script'
    | 'panic'
    | 'timeout'
    | 'unknown';

/** Load failures use the two fixed entrypoints, panics carry the rust function name */
export type WasmEntrypoint = 'worker-load' | 'ui-load' | (string & {});

export type WasmCapability =
    | 'supported'
    | 'unsupported'
    | 'edge-enhanced-security'
    | 'safari-lockdown'
    | 'blocked-unknown';

export type WasmFailureReport = {
    error: unknown;
    entrypoint: WasmEntrypoint;
    /** Overrides the category inferred from the error, for signals
     * `categorizeWasm` can't see (e.g. `browser.runtime.lastError`) */
    category?: WasmCategory;
    actor?: Maybe<ClientEndpoint>;
};
