/** We're using a Proxy here to avoid loading the UI WASM file in
 * contexts where it should not live. This ensures that the RustUI
 * module is not executed in workers or content-scripts */
import type * as RustUIModule from '@protontech/pass-rust-core/ui';
import { transfer } from 'comlink';

import type { Maybe } from '../../../types/utils';
import { logger } from '../../../utils/logger';
import { reportWasmFailure, reportWasmPanic } from '../monitoring/report';
import { isNativeJSError } from '../utils';
import type { RustUIMethod, RustUIParams, RustUIProxy } from './types';
import { RustUIThreadService } from './worker.service';

let service: Maybe<typeof RustUIModule>;

export const preloadRustUI =
    BUILD_TARGET === 'safari'
        ? async () => Promise.resolve()
        : async () => {
              if (service !== undefined || typeof window === 'undefined') return;

              return import(/* webpackChunkName: "rust.ui" */ '@protontech/pass-rust-core/ui')
                  .then((value) => {
                      service = value;
                      logger.debug(`[RustUI] Module v${value.library_version()} loaded`);
                  })
                  .catch((error) => {
                      logger.warn('[RustUI] Failed loading module', error);
                      reportWasmFailure({ error, entrypoint: 'ui-load' });
                  });
          };

const createRustUIWorkerProxy = () =>
    new Proxy<RustUIProxy>({} as any, {
        get(_, property) {
            if (property === 'toJSON') return () => ({ __type: 'RustUIWorkerProxy' });
            if (property === Symbol.toStringTag) return 'RustUIWorkerProxy';

            return (...args: any[]) => {
                switch (property) {
                    case 'mime_type_from_content':
                        const content = (args as RustUIParams<'mime_type_from_content'>)[0];
                        return RustUIThreadService.exec('mime_type_from_content', transfer(content, [content.buffer]));
                    default:
                        return RustUIThreadService.exec(
                            property as RustUIMethod,
                            ...(args as RustUIParams<RustUIMethod>)
                        );
                }
            };
        },
    });

const createRustUIProxy = () =>
    new Proxy<RustUIProxy>({} as any, {
        get(_, property) {
            if (property === 'toJSON') return () => ({ __type: 'RustUIProxy' });
            if (property === Symbol.toStringTag) return 'RustUIProxy';

            return async (...args: any[]) => {
                try {
                    if (!service) throw new Error('`RustUI` module not initialized');
                    return await (service[property as keyof RustUIProxy] as any)(...args);
                } catch (err) {
                    if (isNativeJSError(err)) {
                        logger.warn(`[RustUI] Failed executing ${property.toString()}`, err);
                    }

                    reportWasmPanic(err, property.toString());

                    throw err;
                }
            };
        },
    });

/** Safari WebKit enforces a CSP that restricts direct execution of WASM in extensions
 * pages. As a workaround, we conditionally spawn RustUI in a web worker, while using
 * the standard main-thread proxy implementation for other browsers */
const RustUI = BUILD_TARGET === 'safari' ? createRustUIWorkerProxy() : createRustUIProxy();

export default RustUI;
