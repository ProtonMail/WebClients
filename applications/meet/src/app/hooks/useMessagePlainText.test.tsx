import { renderHook } from '@testing-library/react';

import { useMessagePlainText } from './useMessagePlainText';

vi.mock('@proton/meet/store/hooks', () => ({ useMeetSelector: () => ({}) }));
vi.mock('@proton/meet/store/slices/participants/participantsSlice', () => ({
    selectParticipantDecryptedNameMap: () => ({}),
}));

describe('useMessagePlainText', () => {
    const attachment = { url: 'https://drive.proton.me/urls/ABCDEF123#secretPassword', expires: 1_800_000_000 };

    it('appends the sent file text after the caption', () => {
        const { result } = renderHook(() => useMessagePlainText());

        expect(result.current('look', attachment)).toBe('look Sent a file');
    });

    it('reads a file without a caption as a sent file', () => {
        const { result } = renderHook(() => useMessagePlainText());

        expect(result.current('', attachment)).toBe('Sent a file');
    });

    it('keeps a message without an attachment as written', () => {
        const { result } = renderHook(() => useMessagePlainText());

        expect(result.current('just text')).toBe('just text');
    });
});
