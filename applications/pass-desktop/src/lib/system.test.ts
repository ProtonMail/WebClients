import type { Mock } from 'vitest';

import type * as System from './system';

vi.mock('electron', async () => {
    const { EventEmitter } = await import('node:events');
    return { powerMonitor: Object.assign(new EventEmitter(), { getSystemIdleState: vi.fn(() => 'active') }) };
});

type PowerMonitorDouble = NodeJS.EventEmitter & { getSystemIdleState: Mock<() => string> };

const setPlatform = (platform: NodeJS.Platform) => Object.defineProperty(process, 'platform', { value: platform });

describe('system', () => {
    const platform = process.platform;
    const send = vi.fn();

    const start = async (os: NodeJS.Platform) => {
        setPlatform(os);
        const { system }: typeof System = await import('./system');
        const { powerMonitor } = (await import('electron')) as unknown as { powerMonitor: PowerMonitorDouble };
        powerMonitor.removeAllListeners();
        powerMonitor.getSystemIdleState.mockReset().mockReturnValue('active');
        system(() => ({ webContents: { send } }) as any);
        return powerMonitor;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.resetModules();
        send.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
        setPlatform(platform);
    });

    test.each(['lock-screen', 'suspend'])('`%s` locks the app', async (event) => {
        const powerMonitor = await start('darwin');
        powerMonitor.emit(event);
        expect(send.mock.calls).toEqual([['system:lock']]);
    });

    test.each(['resume', 'unlock-screen'])('`%s` wakes the app', async (event) => {
        const powerMonitor = await start('darwin');
        powerMonitor.emit(event);
        await vi.advanceTimersByTimeAsync(250);
        expect(send.mock.calls).toEqual([['system:wake']]);
    });

    test('a locked screen on Linux locks the app once per lock', async () => {
        const powerMonitor = await start('linux');

        await vi.advanceTimersByTimeAsync(10_000);
        expect(send).not.toHaveBeenCalled();

        powerMonitor.getSystemIdleState.mockReturnValue('locked');
        await vi.advanceTimersByTimeAsync(30_000);
        expect(send.mock.calls).toEqual([['system:lock']]);

        powerMonitor.getSystemIdleState.mockReturnValue('active');
        await vi.advanceTimersByTimeAsync(10_000);
        powerMonitor.getSystemIdleState.mockReturnValue('locked');
        await vi.advanceTimersByTimeAsync(10_000);
        expect(send.mock.calls).toEqual([['system:lock'], ['system:lock']]);
    });

    test('the idle state is not polled outside Linux', async () => {
        const powerMonitor = await start('darwin');
        await vi.advanceTimersByTimeAsync(30_000);
        expect(powerMonitor.getSystemIdleState).not.toHaveBeenCalled();
    });
});
