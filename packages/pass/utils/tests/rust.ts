/** Rust proxies resolve every call asynchronously, whether the WASM module runs
 * in-thread or in a worker: mocks backed by the real module must do the same */
export const createAsyncModuleProxy = <T extends object>(module: T): T =>
    new Proxy(module, {
        get: (target, property) => {
            const value = Reflect.get(target, property);
            return typeof value === 'function'
                ? async (...args: unknown[]) => Reflect.apply(value, target, args)
                : value;
        },
    });
