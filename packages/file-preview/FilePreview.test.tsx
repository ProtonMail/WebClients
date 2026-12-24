import { render } from '@testing-library/react';

import { FilePreviewContent } from './FilePreview';

const PDF = '%PDF-1.4\n';

describe('FilePreviewContent', () => {
    beforeEach(() => {
        URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
        URL.revokeObjectURL = vi.fn();
    });

    it('uses the Drive splash only when the streaming preview asks for it', () => {
        const preview = render(
            <FilePreviewContent mimeType="video/mp4" isLoading videoStreaming={{ isLoading: true }} />
        );
        expect(preview.getByText('Loading preview')).toBeInTheDocument();
        preview.rerender(
            <FilePreviewContent
                mimeType="video/mp4"
                isLoading
                videoStreaming={{ isLoading: true, showDriveSplash: true }}
            />
        );
        expect(preview.getByRole('status', { name: 'Loading video…' })).toBeInTheDocument();
        expect(preview.queryByText('Loading preview')).toBeNull();
    });

    it.each([
        ['text/pdf', 'invoice.pdf', PDF, 'pdf'],
        ['application/octet-stream', 'SCAN.PDF', PDF, 'pdf'],
        ['application/pdf', 'file.bin', PDF, 'pdf'],
        ['application/pdf', 'file.bin', 'hello', 'pdf'],
        ['text/pdf', 'invoice.txt', PDF, 'text'],
        ['text/plain', 'notes.pdf', 'hello', 'text'],
        ['text/plain', 'invoice.pdf.txt', PDF, 'text'],
        ['text/plain', 'notes_pdf', PDF, 'text'],
        ['text/plain', 'notes.txt', 'hello', 'text'],
    ])('opens %s named %s with %j in the %s viewer', (mimeType, fileName, contents, expected) => {
        const { container } = render(
            <FilePreviewContent
                isLoading={false}
                mimeType={mimeType}
                fileName={fileName}
                contents={[new TextEncoder().encode(contents)]}
            />
        );

        expect(!!container.querySelector('object[type="application/pdf"]')).toBe(expected === 'pdf');
        expect(!!container.querySelector('.file-preview-text')).toBe(expected === 'text');
    });

    describe('untrusted media types', () => {
        const renderPreview = (mimeType: string, fileName = 'file') =>
            render(
                <FilePreviewContent
                    isLoading={false}
                    mimeType={mimeType}
                    fileName={fileName}
                    contents={[new Uint8Array([1, 2, 3])]}
                />
            );

        const getBlobTypes = () =>
            (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls.map(([blob]) => (blob as Blob).type);

        it.each([
            'audio/mpeg,text/html',
            'audio/mpeg, text/html',
            'text/html,audio/mpeg',
            'audio/mpeg/html',
            'video/mp4,text/html',
            'image/png,image/svg+xml',
            'application/pdf,text/html',
        ])('shows no inline preview and builds no blob for %j', (mimeType) => {
            const { container, getByTestId } = renderPreview(mimeType);

            expect(container.querySelector('audio, video, object, .file-preview-image')).toBeNull();
            expect(getByTestId('file-preview:unsupported-preview-text')).toBeInTheDocument();
            expect(URL.createObjectURL).not.toHaveBeenCalled();
        });

        it.each([
            ['audio/mpeg', 'audio', 'audio/mpeg'],
            ['AUDIO/MPEG', 'audio', 'audio/mpeg'],
            [' audio/mpeg ', 'audio', 'audio/mpeg'],
            ['audio/mpeg; codecs=mp3', 'audio', 'audio/mpeg'],
            ['audio/mpeg; x=text/html', 'audio', 'audio/mpeg'],
            ['Video/MP4; codecs=avc1', 'video', 'video/mp4'],
            ['image/PNG; x=image/svg+xml', 'img.file-preview-image', 'image/png'],
        ])('previews %j in the %s viewer with a %s blob', (mimeType, element, blobType) => {
            const { container } = renderPreview(mimeType);

            expect(container.querySelector(element)).not.toBeNull();
            expect(getBlobTypes()).toEqual([blobType]);
        });

        it('builds the PDF blob with the PDF type only', () => {
            renderPreview('Application/PDF; x=text/html', 'file.pdf');

            expect(getBlobTypes()).toEqual(['application/pdf']);
        });

        it('shows text/html as plain text, without a blob', () => {
            const { container } = renderPreview('text/html; charset=utf-8');

            expect(container.querySelector('.file-preview-text')).not.toBeNull();
            expect(URL.createObjectURL).not.toHaveBeenCalled();
        });
    });
});
