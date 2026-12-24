import { render } from '@testing-library/react';

import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { Notifications, PreviewPage } from '@proton/drive/modules/testing/pageObjects';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';

import { VideoDiagnosticsButton } from './VideoDiagnosticsButton';
import { useVideoDiagnosticsListeners } from './useVideoDiagnosticsListeners';
import { createVideoDiagnostics, type VideoDiagnostics } from './videoDiagnostics';

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({ default: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceError: vi.fn(),
}));

function PreviewRoot({ diagnostics, showButton }: { diagnostics: VideoDiagnostics; showButton: boolean }) {
    const rootRef = useVideoDiagnosticsListeners(diagnostics);
    return <div ref={rootRef}>{showButton && <VideoDiagnosticsButton diagnostics={diagnostics} />}</div>;
}

it('downloads a fresh journal after an uncaught error and a second error in the buffered preview', async () => {
    const driver = createHappyDomPageDriver();
    const preview = new PreviewPage(driver, new Notifications(driver));
    const diagnostics = createVideoDiagnostics('video/mp4; name=private.mp4', 10000000, 20);
    diagnostics.setProfile({
        video: 'hevc',
        audio: 'aac',
        converted: false,
        details: { format: 'mp4', audioTracks: 2, channels: 2, sampleRate: 48000, fps: 25 },
    });
    const { container, rerender, unmount } = render(<PreviewRoot diagnostics={diagnostics} showButton={false} />);
    try {
        diagnostics.changeRoute('sandbox');
        diagnostics.observe('sandbox_uncaught');
        diagnostics.changeRoute('buffer');
        const video = document.createElement('video');
        container.firstElementChild?.append(video);
        video.dispatchEvent(new Event('error'));
        video.remove();
        rerender(<PreviewRoot diagnostics={diagnostics} showButton />);
        await preview.openVideoDiagnostics();
        await preview.verifyVideoLogExportAvailable();
        await driver.expect.visible(driver.root.getByText('4 Mb/s', { exact: true }));
        await driver.expect.visible(driver.root.getByText('H.265 (HEVC)'));
        await driver.expect.visible(driver.root.getByText('48 kHz'));
        await driver.expect.visible(driver.root.getByText('0:20', { exact: true }));
        await driver.expect.hidden(driver.root.getByText('Recent events'));
        await driver.expect.hidden(driver.root.getByText('Buffering events'));
        expect(downloadFile).not.toHaveBeenCalled();
        await preview.downloadVideoLogs();
        expect(downloadFile).toHaveBeenCalledOnce();
        const [blob, filename] = vi.mocked(downloadFile).mock.calls[0];
        expect(filename).toBe('drive-video-diagnostics.json');
        const text = await blob?.text();
        expect(text).toContain('sandbox_uncaught');
        expect(text).not.toContain('private');
        expect(JSON.parse(text ?? '')).toMatchObject({ lastIssue: { route: 'buffer', code: 'media' } });
    } finally {
        unmount();
        diagnostics.stopTimer();
    }
});

it('detaches the previous journal when the file changes without a diagnostics button', () => {
    const previous = createVideoDiagnostics('video/mp4');
    const current = createVideoDiagnostics('video/webm');
    const { container, rerender, unmount } = render(<PreviewRoot diagnostics={previous} showButton={false} />);
    try {
        const video = document.createElement('video');
        container.firstElementChild?.append(video);
        video.dispatchEvent(new Event('playing'));
        rerender(<PreviewRoot diagnostics={current} showButton={false} />);
        video.dispatchEvent(new Event('pause'));
        expect(previous.snapshot().lastEvent).toBe('playing');
        expect(current.snapshot().lastEvent).toBe('pause');
    } finally {
        unmount();
    }
});
