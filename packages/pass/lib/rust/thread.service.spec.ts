import { type Endpoint, expose, proxy, transferHandlers } from 'comlink';
import type { Mock } from 'vitest';
import { MessageChannel, type MessagePort } from 'worker_threads';

import type { Maybe } from '../../types/utils';
import { reportWasmFailure, reportWasmPanic } from './monitoring/report';
import { createRustThreadService } from './thread.service';
import { registerCryptoTransferHandlers } from './transfer';

vi.mock('./monitoring/report', () => ({ reportWasmFailure: vi.fn(), reportWasmPanic: vi.fn() }));
vi.mock('./constants', () => ({ WASM_PROCEDURE_TIMEOUT: 100 }));

type TestMethods = {
    add: { args: [number, number]; return: number };
    fail: { args: []; return: void };
    failWithString: { args: []; return: void };
    hang: { args: []; return: void };
    size: { args: [Uint8Array<ArrayBuffer>]; return: number };
};

const testModule = {
    add: (a: number, b: number) => a + b,
    fail: () => {
        throw new Error('PrefixEmpty');
    },
    failWithString: () => {
        throw 'InvalidCharacter';
    },
    hang: () => new Promise<void>(() => {}),
    size: (bytes: Uint8Array<ArrayBuffer>) => bytes.length,
};

type TestWorker = Worker & { crash: (message: string) => void; terminate: Mock };

const ports: MessagePort[] = [];

class TrackedMessageChannel extends MessageChannel {
    constructor() {
        super();
        ports.push(this.port1, this.port2);
    }
}

const createWorker = (load: () => Promise<unknown>): TestWorker => {
    const { port1, port2 } = new TrackedMessageChannel();
    expose({ load }, port2 as unknown as Endpoint);

    let onError: Maybe<(event: ErrorEvent) => void>;
    const addEventListener = port1.addEventListener.bind(port1);
    const removeEventListener = port1.removeEventListener.bind(port1);

    return Object.assign(port1, {
        addEventListener: (type: string, listener: any, options?: any) =>
            type === 'error' ? (onError = listener) : addEventListener(type, listener, options),
        removeEventListener: (type: string, listener: any, options?: any) =>
            type === 'error' ? (onError = undefined) : removeEventListener(type, listener, options),
        crash: (message: string) => onError?.({ message } as ErrorEvent),
        terminate: vi.fn(),
    }) as unknown as TestWorker;
};

describe('`createRustThreadService`', () => {
    /** jsdom has no `MessageChannel`: comlink's `proxy` needs one */
    beforeAll(() => Object.assign(globalThis, { MessageChannel: TrackedMessageChannel }));
    afterAll(() => Object.assign(globalThis, { MessageChannel: undefined }));
    afterEach(() => {
        ports.splice(0).forEach((port) => port.close());
        vi.clearAllMocks();
    });

    test('should spawn the worker lazily and only once', async () => {
        const spawn = vi.fn(() => createWorker(async () => proxy(testModule)));
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', spawn);

        expect(spawn).not.toHaveBeenCalled();
        await expect(service.exec('add', 1, 2)).resolves.toBe(3);
        await expect(service.exec('add', 2, 3)).resolves.toBe(5);
        expect(spawn).toHaveBeenCalledTimes(1);
    });

    test('should forward rust errors with their message', async () => {
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', () =>
            createWorker(async () => proxy(testModule))
        );

        await expect(service.exec('fail')).rejects.toThrow('PrefixEmpty');
        await expect(service.exec('failWithString')).rejects.toThrow('InvalidCharacter');
        expect(reportWasmPanic).toHaveBeenCalledWith(expect.objectContaining({ message: 'PrefixEmpty' }), 'fail');
        expect(reportWasmPanic).toHaveBeenCalledWith('InvalidCharacter', 'failWithString');
        expect(reportWasmFailure).not.toHaveBeenCalled();
    });

    test('should reject every call when the WASM module fails to load', async () => {
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', () =>
            createWorker(async () => {
                throw new Error('Failed to fetch');
            })
        );

        await expect(service.exec('add', 1, 2)).rejects.toThrow('Failed to fetch');
        await expect(service.exec('add', 1, 2)).rejects.toThrow('Failed to fetch');
        expect(reportWasmFailure).toHaveBeenCalledTimes(1);
        expect(reportWasmFailure).toHaveBeenCalledWith({
            error: expect.objectContaining({ message: 'Failed to fetch' }),
            entrypoint: 'worker-load',
        });
    });

    test('should reject and report a `worker-script` failure when the worker errors before loading', async () => {
        const worker = createWorker(() => new Promise(() => {}));
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', () => worker);

        const result = service.exec('add', 1, 2);
        worker.crash('Script error');

        await expect(result).rejects.toThrow('Script error');
        expect(reportWasmFailure).toHaveBeenCalledTimes(1);
        expect(reportWasmFailure).toHaveBeenCalledWith({
            error: expect.objectContaining({ message: 'Script error' }),
            entrypoint: 'worker-load',
            category: 'worker-script',
        });
    });

    test('should name a worker script that failed to load without a message', async () => {
        const worker = createWorker(() => new Promise(() => {}));
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', () => worker);

        const result = service.exec('add', 1, 2);
        worker.crash('');

        await expect(result).rejects.toThrow('Test worker script failed');
        expect(reportWasmFailure).toHaveBeenCalledWith({
            error: expect.objectContaining({ message: 'Test worker script failed' }),
            entrypoint: 'worker-load',
            category: 'worker-script',
        });
    });

    test('should not report a worker error after loading', async () => {
        const worker = createWorker(async () => proxy(testModule));
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', () => worker);

        await expect(service.exec('add', 1, 2)).resolves.toBe(3);
        worker.crash('late');

        expect(reportWasmFailure).not.toHaveBeenCalled();
    });

    test('should reject, report and respawn the worker when calls never settle', async () => {
        const workers: TestWorker[] = [];
        const spawn = vi.fn(() => {
            const worker = createWorker(async () => proxy(testModule));
            workers.push(worker);
            return worker;
        });
        const service = createRustThreadService<TestMethods>('Test', 'worker-load', spawn);

        await expect(Promise.all([service.exec('hang'), service.exec('hang')])).rejects.toThrow(
            'Test call timed out [hang]'
        );
        expect(reportWasmFailure).toHaveBeenCalledWith({
            error: expect.objectContaining({ message: 'Test call timed out [hang]' }),
            entrypoint: 'hang',
            category: 'timeout',
        });
        expect(workers[0].terminate).toHaveBeenCalledTimes(1);

        await expect(service.exec('add', 1, 2)).resolves.toBe(3);
        expect(spawn).toHaveBeenCalledTimes(2);
        expect(workers[1].terminate).not.toHaveBeenCalled();
    });

    /** Both ends share one comlink registry here: once the argument is
     * encoded with the main thread handler, the registry becomes the
     * worker's, which only holds what `registerCryptoTransferHandlers` adds */
    test('should decode binary arguments encoded by the crypto transfer handler', async () => {
        transferHandlers.set('Uint8Array', {
            canHandle: (value): value is Uint8Array<ArrayBuffer> => value instanceof Uint8Array,
            serialize: (bytes: Uint8Array<ArrayBuffer>) => {
                transferHandlers.delete('Uint8Array');
                registerCryptoTransferHandlers();
                return [bytes, []];
            },
            deserialize: (bytes: Uint8Array<ArrayBuffer>) => bytes,
        });

        try {
            const service = createRustThreadService<TestMethods>('Test', 'worker-load', () =>
                createWorker(async () => proxy(testModule))
            );
            await expect(service.exec('size', new Uint8Array(32))).resolves.toBe(32);
        } finally {
            transferHandlers.delete('Uint8Array');
        }
    });
});
