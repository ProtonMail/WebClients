import { PROXY_IMG_URL } from '@proton/shared/lib/api/images';

import { cleanProblematicImagesFromClipboardContent } from './cleanProblematicImagesFromClipboardContent';

describe('cleanProxyImagesFromClipboardContent', () => {
    const mockSetData = vi.fn();
    const mockClipboardEvent: ClipboardEvent = {
        clipboardData: {
            setData: mockSetData,
        },
        preventDefault: vi.fn(),
    } as any;
    const mockDragEvent: DragEvent = {
        dataTransfer: {
            setData: mockSetData,
        },
    } as any;

    // Get selection from html content (as string)
    const setup = (content: string) => {
        const container = document.createElement('div');
        container.innerHTML = content;
        document.body.appendChild(container);

        const range = document.createRange();
        range.selectNodeContents(container);

        const selection = window.getSelection();
        if (selection) {
            selection.removeAllRanges();
            selection.addRange(range);
        }

        return selection!;
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should replace images proxy urls with original urls from copied content [copy event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before images</p>
<img src="https://mail.proton.me/api/${PROXY_IMG_URL}?Url=https://image.com/image.png&DryRun=1">
<p>Text in the middle</p>
<img src="https://image.com/image.png">
<p>Text after images</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before images</p>
<img src="https://image.com/image.png">
<p>Text in the middle</p>
<img src="https://image.com/image.png">
<p>Text after images</p>
</div>`;

        const expectedPlainSelection = `Text before images\n\nText in the middle\n\nText after images`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should do nothing if no range is found [copy event]', () => {
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, null, true);

        expect(mockSetData).not.toHaveBeenCalled();
    });

    it('should keep content properly formatted [copy event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>First paragraph</p>
<p>Second paragraph</p>
<a href="https://example.com">Link below</a>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        // A bit strange, but turndown is inserting a space between the line breaks
        const expectedPlainSelection = `First paragraph\n\nSecond paragraph\n\nLink below`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(content);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should replace images proxy urls with original urls from copied content [drag event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before images</p>
<img src="https://mail.proton.me/api/${PROXY_IMG_URL}?Url=https://image.com/image.png&DryRun=1">
<p>Text in the middle</p>
<img src="https://image.com/image.png">
<p>Text after images</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before images</p>
<img src="https://image.com/image.png">
<p>Text in the middle</p>
<img src="https://image.com/image.png">
<p>Text after images</p>
</div>`;

        const expectedPlainSelection = `Text before images\n\nText in the middle\n\nText after images`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should restore the original URL for a single drag without loading it in the message document', () => {
        const imgAlt = 'image alt text';
        const img = document.createElement('img');
        img.src = `https://mail.proton.me/api/${PROXY_IMG_URL}?Url=https://image.com/image.png&DryRun=1`;
        img.alt = imgAlt;
        const mockDragEvent: DragEvent = {
            target: img,
            dataTransfer: {
                setData: mockSetData,
            },
        } as any;
        const selection = { rangeCount: 0 } as Selection;
        const setAttribute = vi.spyOn(HTMLImageElement.prototype, 'setAttribute');
        const setSrc = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
        try {
            cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, selection, true);
            const sourceWrites = [
                ...setSrc.mock.contexts,
                ...setAttribute.mock.contexts.filter((_, index) => setAttribute.mock.calls[index][0] === 'src'),
            ];
            const wroteToMessageImage = sourceWrites.some(
                (target) => target instanceof HTMLImageElement && target.ownerDocument === img.ownerDocument
            );
            expect(wroteToMessageImage).toBe(false);
        } finally {
            setSrc.mockRestore();
            setAttribute.mockRestore();
        }

        const expectedHTMLSelection = `<img src="https://image.com/image.png" alt="${imgAlt}">`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual('');
    });

    it('should do nothing if no range is found [drag event]', () => {
        cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, null, true);

        expect(mockSetData).not.toHaveBeenCalled();
    });

    it('should keep content properly formatted [drag event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>First paragraph</p>
<p>Second paragraph</p>
<a href="https://example.com">Link below</a>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, selection, true);

        // A bit strange, but turndown is inserting a space between the line breaks
        const expectedPlainSelection = `First paragraph\n\nSecond paragraph\n\nLink below`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(content);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should remove blob: embedded images from copied content [copy event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>
<img src="blob:https://mail.proton.dev/whatever" alt="Screenshot" class="proton-embedded">
<p>Text after image</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>

<p>Text after image</p>
</div>`;

        const expectedPlainSelection = `Text before image\n\nText after image`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should remove cid: embedded images from copied content [copy event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>
<img src="cid:image123@mail.proton.me" alt="Embedded">
<p>Text after image</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>

<p>Text after image</p>
</div>`;

        const expectedPlainSelection = `Text before image\n\nText after image`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should keep data: URLs (base64 images) in copied content [copy event]', () => {
        const dataURL = 'data:image/png;base64,whatever';
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>
<img src="${dataURL}" alt="Base64 image">
<p>Text after image</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        const expectedPlainSelection = `Text before image\n\nText after image`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(content);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should handle mixed image types correctly [copy event]', () => {
        const dataURL = 'data:image/png;base64,whatever';
        const httpURL = 'https://image.com/image.png';
        const proxyURL = `https://mail.proton.me/api/${PROXY_IMG_URL}?Url=https://external.com/image.png&DryRun=1`;
        const blobURL = 'blob:https://mail.proton.dev/whatever';
        const cidURL = 'cid:image123@mail.proton.me';

        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<img src="${dataURL}" alt="base64">
<img src="${httpURL}" alt="external">
<img src="${proxyURL}" alt="proxy">
<img src="${blobURL}" alt="blob">
<img src="${cidURL}" alt="cid">
</div>`;

        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('copy', mockClipboardEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<img src="${dataURL}" alt="base64">
<img src="${httpURL}" alt="external">
<img src="https://external.com/image.png" alt="proxy">


</div>`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);
    });

    it('should remove blob: embedded images from copied content [drag event]', () => {
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>
<img src="blob:https://mail.proton.dev/whatever" alt="Screenshot" class="proton-embedded">
<p>Text after image</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, selection, true);

        const expectedHTMLSelection = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>

<p>Text after image</p>
</div>`;

        const expectedPlainSelection = `Text before image\n\nText after image`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(expectedHTMLSelection);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });

    it('should keep data: URLs (base64 images) in copied content [drag event]', () => {
        const dataURL = 'data:image/png;base64,whatever';
        const content = `<div xmlns="http://www.w3.org/1999/xhtml">
<p>Text before image</p>
<img src="${dataURL}" alt="Base64 image">
<p>Text after image</p>
</div>`;
        const selection = setup(content);
        cleanProblematicImagesFromClipboardContent('drag', mockDragEvent, selection, true);

        const expectedPlainSelection = `Text before image\n\nText after image`;

        expect(mockSetData.mock.calls[0][0]).toEqual('text/html');
        expect(mockSetData.mock.calls[0][1]).toEqual(content);

        expect(mockSetData.mock.calls[1][0]).toEqual('text/plain');
        expect(mockSetData.mock.calls[1][1]).toEqual(expectedPlainSelection);
    });
});
