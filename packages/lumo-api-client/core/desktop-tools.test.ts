import { vi } from 'vitest';

import {
    completeDesktopFileRead,
    createDesktopClientToolExecutor,
    normalizeDesktopToolResult,
    supportsDesktopScheduleReadOnly,
} from './desktop-tools';
import type { DesktopExternalTools, ScheduleExecutionInput } from './desktop-tools';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
let bridge: DesktopExternalTools;

beforeEach(() => {
    bridge = {
        registerScheduleExecutionContext: vi.fn(async () => ({ connectionId: 'connection', runId: 'run' })),
        getTools: () => [],
        executeToolCalls: vi.fn(async () => []),
    };
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { __TAURI__: { external_tools: bridge }, addEventListener: vi.fn() },
    });
});
afterAll(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
});

const permissions: ScheduleExecutionInput = {
    runId: 'run',
    connectorIds: ['mail'],
    autoApprove: true,
    readOnlyConnectorIds: ['mail'],
};

test('read-only schedules require explicit capability support before registering or invoking tools', async () => {
    expect(supportsDesktopScheduleReadOnly()).toBe(false);
    const executor = createDesktopClientToolExecutor(permissions);
    await expect(executor.getClientTools!()).rejects.toThrow('Update Lumo Desktop');
    await expect(executor.execute([{ id: 'call', name: 'mail__send', arguments: '{}' }])).rejects.toThrow(
        'Update Lumo Desktop'
    );
    expect(bridge.registerScheduleExecutionContext).not.toHaveBeenCalled();
    expect(bridge.executeToolCalls).not.toHaveBeenCalled();
});

test('supported desktops receive an immutable snapshot of both connector lists', async () => {
    bridge.scheduleExecutionCapabilities = { readOnlyConnectors: true };
    expect(supportsDesktopScheduleReadOnly()).toBe(true);
    const input = { ...permissions, connectorIds: ['mail'], readOnlyConnectorIds: ['mail'] };
    const executor = createDesktopClientToolExecutor(input);
    input.connectorIds.push('shell');
    input.readOnlyConnectorIds.length = 0;
    await executor.getClientTools!();
    expect(bridge.registerScheduleExecutionContext).toHaveBeenCalledWith(permissions);
});

test.each([undefined, []])(
    'legacy schedules with readOnlyConnectorIds=%s still run on older desktops',
    async (readOnlyConnectorIds) => {
        await createDesktopClientToolExecutor({ ...permissions, readOnlyConnectorIds }).getClientTools!();
        expect(bridge.registerScheduleExecutionContext).toHaveBeenCalledTimes(1);
    }
);

test('conversation executors tell native which conversation each call belongs to', async () => {
    await createDesktopClientToolExecutor(undefined, { conversationId: 'conversation' }).execute([
        { id: 'call', name: 'mail__read', arguments: '{}' },
    ]);
    expect(bridge.executeToolCalls).toHaveBeenCalledWith(expect.any(Array), undefined, {
        conversationId: 'conversation',
    });
});

test('only trusted outer metadata becomes a saved-result reference', () => {
    const metadata = { result_id: 'native-id', total_bytes: 123_456 };
    const content = JSON.stringify({ resultReference: metadata });
    expect(normalizeDesktopToolResult({ content }).resultReference).toBeUndefined();
    expect(normalizeDesktopToolResult({ content, resultReference: metadata })).toMatchObject({
        content,
        resultReference: { provider: 'desktop', resultId: 'native-id', totalBytes: 123_456 },
    });
    expect(
        normalizeDesktopToolResult({ content, resultReference: { ...metadata, total_bytes: -1 } }).resultReference
    ).toBeUndefined();
});

test('converted files use optional native reference transport and retain the legacy fallback', async () => {
    bridge.completeFileRead = vi.fn(async () => 'legacy preview');
    expect(await completeDesktopFileRead('receipt', 'converted')).toEqual({ content: 'legacy preview' });
    bridge.completeFileReadWithReference = vi.fn(async () => ({
        value: 'bounded preview',
        result_reference: { result_id: 'original', total_bytes: 100_000 },
    }));
    expect(await completeDesktopFileRead('receipt', 'converted')).toMatchObject({
        content: 'bounded preview',
        resultReference: { provider: 'desktop', resultId: 'original', totalBytes: 100_000 },
    });
    expect(bridge.completeFileReadWithReference).toHaveBeenCalledWith('receipt', 'converted');
    expect(bridge.completeFileRead).toHaveBeenCalledTimes(1);
});

test.each(['legacy preview', null])('falls back when the optional bridge returns %s', async (result) => {
    bridge.completeFileRead = vi.fn(async () => 'legacy preview');
    bridge.completeFileReadWithReference = vi.fn(async () => result);
    expect(await completeDesktopFileRead('receipt', 'converted')).toEqual({ content: 'legacy preview' });
    expect(bridge.completeFileRead).toHaveBeenCalledWith('receipt', 'converted');
});
