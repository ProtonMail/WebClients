import { render, screen } from '@testing-library/react';

import { pullAttachmentRequest } from '../../../redux/slices/core/attachments';
import { attachmentDataCache } from '../../../services/attachmentDataCache';
import { FilePreviewPanel } from './FilePreviewPanel';

const image = { id: 'image', filename: 'sample.png', mimeType: 'image/png', uploadedAt: '2026-01-01' };
const other = { ...image, id: 'other', filename: 'other.png' };
const driveFile = { ...image, id: 'drive', filename: 'notes.txt', mimeType: 'text/plain', driveNodeId: 'node' };
const state = {
    user: { value: { ID: 'user' } },
    attachments: { image, other, drive: driveFile },
    idmap: { local2remote: { attachment: { image: 'remote', drive: 'remote-drive' } } },
    attachmentLoadingState: {} as Record<string, { loading: boolean; deleted?: boolean }>,
};
const dispatch = vi.fn();
const retrieveDocumentForMention = vi.fn();
vi.mock('../../../services/search/searchService', () => ({
    SearchService: { get: () => ({ ensureManifestReady: async () => {}, retrieveDocumentForMention }) },
}));
vi.mock('../../../redux/hooks', () => ({
    useLumoDispatch: () => dispatch,
    useLumoSelector: (select: (s: typeof state) => unknown) => select(state),
}));
vi.mock('../../Composer/hooks/useNativeComposerVisibilityApi', () => ({ useNativeComposerVisibilityApi: vi.fn() }));
vi.mock('../../LumoIcon/LumoIcon', () => ({ LumoIcon: () => null }));
vi.mock('../../LumoMarkdown/LazyMarkdownComponents', () => ({
    LazyProgressiveMarkdownRenderer: ({ content }: { content: string }) => <p>{content}</p>,
}));
const panel = (attachment = image) => (
    <FilePreviewPanel attachment={attachment} spaceId="space" onBack={vi.fn()} onClose={vi.fn()} />
);
afterEach(() => {
    attachmentDataCache.clear();
    state.attachmentLoadingState = {};
    dispatch.mockClear();
    vi.unstubAllGlobals();
});
it('displays downloaded bytes with unchanged metadata and clears the image when switching files', () => {
    class TestURL extends URL {
        static createObjectURL = vi.fn(() => 'blob:restored');
        static revokeObjectURL = vi.fn();
    }
    vi.stubGlobal('URL', TestURL);
    state.attachmentLoadingState.image = { loading: true };
    const { rerender } = render(panel());
    expect(screen.queryByRole('img')).toBeNull();
    attachmentDataCache.setData(image.id, new Uint8Array([1, 2, 3]));
    state.attachmentLoadingState = {};
    rerender(panel());
    expect(screen.getByRole('img', { name: image.filename })).toHaveAttribute('src', 'blob:restored');
    rerender(panel(other));
    expect(screen.queryByRole('img')).toBeNull();
    expect(TestURL.revokeObjectURL).toHaveBeenCalledWith('blob:restored');
});
it('does not request a deleted image', () => {
    state.attachmentLoadingState.image = { loading: false, deleted: true };
    render(panel());
    expect(dispatch).not.toHaveBeenCalled();
});

it('previews a synced Drive reference from the index even when it has a remote ID', async () => {
    retrieveDocumentForMention.mockReturnValue({ id: 'node', name: 'notes.txt', content: 'Text from the index' });
    render(panel(driveFile));
    expect(await screen.findByText('Text from the index')).toBeInTheDocument();
    expect(retrieveDocumentForMention).toHaveBeenCalledWith('notes.txt', 'space', undefined, 'node');
    expect(dispatch).not.toHaveBeenCalledWith(pullAttachmentRequest({ id: driveFile.id, spaceId: 'space' }));
});

it('downloads a manual upload by ID without looking it up in the index', () => {
    retrieveDocumentForMention.mockClear();
    render(panel());
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(pullAttachmentRequest({ id: image.id, spaceId: 'space' }));
    expect(retrieveDocumentForMention).not.toHaveBeenCalled();
});
