import { categorizeWasm, isWasmPanic } from './categorize';

const createNamedError = (name: string, message: string) => Object.assign(new Error(message), { name });

describe('`categorizeWasm`', () => {
    test('should categorize content security policy hints as `csp-blocked`', () => {
        expect(categorizeWasm(new Error("Refused to compile: 'wasm-unsafe-eval'"))).toBe('csp-blocked');
        expect(categorizeWasm(new Error('blocked by Content Security Policy'))).toBe('csp-blocked');
    });

    test('should categorize `ChromeMethodBFE` as `chrome-bfe`', () => {
        expect(categorizeWasm(new Error('ChromeMethodBFE failed'))).toBe('chrome-bfe');
    });

    test('should categorize chunk and fetch failures as `network`', () => {
        expect(categorizeWasm(new Error('Loading chunk rust.main failed'))).toBe('network');
        expect(categorizeWasm(new TypeError('Failed to fetch'))).toBe('network');
    });

    test('should categorize a blocked worker constructor as `worker-spawn`', () => {
        expect(categorizeWasm(new Error("Failed to construct 'Worker': blocked"))).toBe('worker-spawn');
    });

    test('should categorize WebAssembly compile and link errors as `compile`', () => {
        expect(categorizeWasm(createNamedError('CompileError', 'invalid magic number'))).toBe('compile');
        expect(categorizeWasm(createNamedError('LinkError', 'import not found'))).toBe('compile');
    });

    test('should categorize memory failures as `oom`', () => {
        expect(categorizeWasm(new RangeError('Maximum call stack'))).toBe('oom');
        expect(categorizeWasm(new Error('WebAssembly memory allocation failed'))).toBe('oom');
    });

    test('should prefer `csp-blocked` over `oom` on a RangeError with a CSP hint', () => {
        expect(categorizeWasm(new RangeError("'wasm-unsafe-eval' rejected"))).toBe('csp-blocked');
    });

    test('should fall back to `unknown`, including for non-Error values', () => {
        expect(categorizeWasm(new Error('something odd'))).toBe('unknown');
        expect(categorizeWasm(undefined)).toBe('unknown');
        expect(categorizeWasm('Failed to fetch')).toBe('network');
    });

    test('should categorize a runtime without WebAssembly as `unsupported`', () => {
        const original = global.WebAssembly;
        // @ts-expect-error simulating a runtime without WASM
        delete global.WebAssembly;

        try {
            expect(categorizeWasm(new Error('Failed to fetch'))).toBe('unsupported');
        } finally {
            global.WebAssembly = original;
        }
    });
});

describe('`isWasmPanic`', () => {
    test('should detect WebAssembly runtime errors, including after a Comlink round-trip', () => {
        expect(isWasmPanic(new WebAssembly.RuntimeError('unreachable'))).toBe(true);
        expect(isWasmPanic(createNamedError('RuntimeError', 'unreachable'))).toBe(true);
    });

    test('should ignore errors returned by rust', () => {
        expect(isWasmPanic(new Error('PrefixEmpty'))).toBe(false);
        expect(isWasmPanic('InvalidCharacter')).toBe(false);
    });
});
