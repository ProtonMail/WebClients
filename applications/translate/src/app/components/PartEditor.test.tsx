import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import type { PartRequests } from './PartEditor';
import { PartEditor, usePartEditor } from './PartEditor';

// The editor of a text of two paragraphs, the second with a line break at its end, as a text file's last one has.
const originals = ['Horaires', 'La bibliothèque ouvre à neuf heures.\n'];
const translations = ['Opening hours', 'The library opens at nine.\n'];

let root: Root;
let container: HTMLDivElement;
const onChange = vi.fn();
const requests: PartRequests = {
    findAlternatives: vi.fn(async () => ['The library opens its doors at nine.']),
    applyComments: vi.fn(async (_, onChanges) => {
        onChanges({ 0: 'Hours' });
        return 1;
    }),
};

const Harness = () => {
    const editor = usePartEditor({ sources: originals, translations, requests, onChange, onUpsell: vi.fn() });
    return <PartEditor editor={editor} originals={originals} toPlain={(_, text) => text} />;
};

const getButton = (text: string) =>
    [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!;
const getField = (label: string) => container.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
/** Types into a field as the browser does, so that React sees it */
const type = (field: HTMLTextAreaElement | HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
    setter.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
};
const openPart = (index: number) =>
    act(() => {
        container.querySelectorAll<HTMLButtonElement>('.translate-parts__translation button')[index].click();
    });
const chooseWay = (way: 'edit' | 'request') =>
    act(() => container.querySelector<HTMLInputElement>(`input[type="radio"][value="${way}"]`)!.click());

describe('PartEditor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        container = document.createElement('div');
        document.body.append(container);
        root = createRoot(container);
        act(() => root.render(<Harness />));
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it('keeps what was typed when it is saved, and not before', () => {
        openPart(1);
        // Left as it was: its line break doesn't make it another translation.
        act(() => getButton('Save').click());
        expect(onChange).not.toHaveBeenCalled();
        expect(container.querySelector('textarea')).toBeNull();

        openPart(1);
        act(() => type(getField('Translation'), 'The library is open from nine.'));
        chooseWay('request');
        expect(onChange).not.toHaveBeenCalled();
        act(() => getButton('Save').click());
        expect(onChange).toHaveBeenCalledWith(1, 'The library is open from nine.');
    });

    it('keeps what was typed when the part closes without "Save"', () => {
        openPart(1);
        act(() => type(getField('Translation'), 'The library is open from nine.'));
        openPart(0);
        expect(onChange).toHaveBeenCalledWith(1, 'The library is open from nine.');
    });

    it('offers other translations, and goes back to an earlier one', async () => {
        openPart(1);
        expect(getButton('Alternatives')).toBeUndefined();
        chooseWay('request');
        expect(container.textContent).toContain('The library opens at nine.');
        await act(async () => getButton('Alternatives').click());
        act(() => getButton('The library opens its doors at nine.').click());
        expect(onChange).toHaveBeenLastCalledWith(1, 'The library opens its doors at nine.');

        chooseWay('edit');
        expect(getField('Translation').value).toBe('The library opens its doors at nine.');
        act(() => container.querySelector<HTMLButtonElement>('button[title="Earlier version"]')!.click());
        expect(onChange).toHaveBeenLastCalledWith(1, 'The library opens at nine.\n');
    });

    it('applies the comments together, and clears them', async () => {
        openPart(0);
        chooseWay('request');
        act(() => type(getField('Comment on this part'), 'Shorter'));
        await act(async () => getButton('Apply 1 comment').click());
        expect(requests.applyComments).toHaveBeenCalledWith(
            { originals, translations, parts: { 0: 'Shorter' }, document: [] },
            expect.any(Function),
            expect.any(Function)
        );
        expect(onChange).toHaveBeenCalledWith(0, 'Hours');
        expect(getButton('Apply comments')).toBeTruthy();
        expect(container.textContent).toContain('1 part changed');
    });
});
