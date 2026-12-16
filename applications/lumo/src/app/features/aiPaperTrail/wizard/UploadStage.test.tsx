import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { UploadStage } from './UploadStage';

const createNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const renderUploadStage = () => {
    const onGenerate = vi.fn();
    const { container } = render(
        <UploadStage
            saveLocallyEnabled={false}
            onSaveLocallyChange={vi.fn()}
            onBack={vi.fn()}
            onGenerate={onGenerate}
        />
    );
    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) {
        throw new Error('Upload file input is missing');
    }
    return {
        onGenerate,
        select: (file: File) => fireEvent.change(input, { target: { files: [file] } }),
    };
};

const generateButton = () => screen.getByRole('button', { name: 'Generate my report' });
const conversationFile = () =>
    new File(
        [JSON.stringify([{ name: 'Example', chat_messages: [{ sender: 'human', text: 'Hello' }] }])],
        'conversations.json'
    );
const downloadUrl = 'https://claude.ai/export/example/download/conversations';
const secondDownloadUrl = 'https://claude.ai/export/example/download/second';
const manifestFile = (downloadCount = 2) => {
    const dataFiles = [
        { category: 'conversations', filename: 'conversations-000.zip', export_url: downloadUrl },
        { category: 'conversations', filename: 'conversations-001.zip', export_url: secondDownloadUrl },
    ].slice(0, downloadCount);
    return new File(
        [JSON.stringify({ version: '1.0', total_files: dataFiles.length, data_files: dataFiles })],
        'manifest.json'
    );
};

describe('AI Paper Trail upload', () => {
    afterEach(() => {
        createNotification.mockClear();
        vi.restoreAllMocks();
    });

    it('shows the manifest link immediately and lets a replacement conversation file generate a report', async () => {
        const { select, onGenerate } = renderUploadStage();

        select(manifestFile());

        const downloads = within(await screen.findByRole('list'));
        expect(downloads.getAllByRole('listitem')).toHaveLength(2);
        const link = downloads.getByRole('link', { name: 'conversations-000.zip' });
        expect(link).toHaveAttribute('href', downloadUrl);
        expect(link).toHaveAttribute('rel', 'noreferrer');
        expect(downloads.getByRole('link', { name: 'conversations-001.zip' })).toHaveAttribute(
            'href',
            secondDownloadUrl
        );
        expect(
            screen.getByText('You uploaded a Claude manifest. It only lists the files in your export.')
        ).toBeVisible();
        expect(
            screen.getByText(
                /We found 2 conversation download links in your manifest\. While signed in to Claude, open one/
            )
        ).toBeVisible();
        expect(generateButton()).toBeDisabled();
        expect(onGenerate).not.toHaveBeenCalled();

        select(conversationFile());

        await waitFor(() => expect(generateButton()).toBeEnabled());
        expect(screen.queryByRole('list')).not.toBeInTheDocument();
        fireEvent.click(generateButton());
        expect(onGenerate).toHaveBeenCalledWith({
            source: 'claude',
            conversations: [{ title: 'Example', userPrompts: [{ text: 'Hello' }] }],
        });
    });

    it('uses singular wording when a manifest contains one download', async () => {
        const { select } = renderUploadStage();

        select(manifestFile(1));

        expect(
            await screen.findByText(
                /We found 1 conversation download link in your manifest\. While signed in to Claude, open it/
            )
        ).toBeVisible();
    });

    it('shows an error for malformed JSON while the file remains selected', async () => {
        const { select } = renderUploadStage();

        select(new File(['{'], 'invalid.json'));

        expect(await screen.findByRole('alert')).toHaveTextContent('The uploaded file is not valid JSON.');
        expect(screen.getByText('invalid.json')).toBeVisible();
        expect(generateButton()).toBeDisabled();
    });

    it('copies the chosen ZIP’s download URL', async () => {
        const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
        const { select } = renderUploadStage();

        select(manifestFile());

        const copy = await screen.findByRole('button', { name: 'Copy download link for conversations-001.zip' });
        fireEvent.focus(copy);
        expect(await screen.findByRole('tooltip')).toHaveTextContent('Copy download link');
        fireEvent.click(copy);

        expect(writeText).toHaveBeenCalledExactlyOnceWith(secondDownloadUrl);
        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ text: 'Download link copied to clipboard' })
        );
    });

    it('reports when clipboard access fails', async () => {
        vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Clipboard unavailable'));
        const { select } = renderUploadStage();

        select(manifestFile());

        const copy = await screen.findByRole('button', { name: 'Copy download link for conversations-000.zip' });
        fireEvent.click(copy);

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Could not copy to clipboard' })
        );
    });

    it('keeps the latest selection when an older file finishes reading later', async () => {
        const { select, onGenerate } = renderUploadStage();
        const manifest = manifestFile();
        const manifestText = await manifest.text();
        const pendingRead = Promise.withResolvers<string>();
        vi.spyOn(manifest, 'text').mockReturnValue(pendingRead.promise);

        select(manifest);
        select(conversationFile());
        await waitFor(() => expect(generateButton()).toBeEnabled());

        await act(async () => pendingRead.resolve(manifestText));

        expect(screen.queryByRole('list')).not.toBeInTheDocument();
        expect(generateButton()).toBeEnabled();
        fireEvent.click(generateButton());
        expect(onGenerate).toHaveBeenCalledTimes(1);
    });
});
