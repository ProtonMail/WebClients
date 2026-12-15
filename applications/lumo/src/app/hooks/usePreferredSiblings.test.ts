import { act, renderHook } from '@testing-library/react';

import type { Message } from '../types';
import { Role } from '../types';
import usePreferredSiblings from './usePreferredSiblings';

const message = (id: string, parentId: string, createdAt: string): Message => ({
    id,
    parentId,
    createdAt,
    role: Role.Assistant,
    conversationId: 'conversation',
});

it('navigates siblings in date order and preserves preferences for other parents', () => {
    const first = message('first', 'parent', '2026-12-08');
    const last = message('last', 'parent', '2026-12-10');
    const other = message('other', 'other-parent', '2026-12-06');
    const { result } = renderHook(() => usePreferredSiblings({ last, first, other }));

    act(() => result.current.preferSibling(other));
    act(() => result.current.getSiblingInfo(first).onNext());
    expect(result.current.preferredSiblings).toEqual(['last', 'other']);

    act(() => result.current.getSiblingInfo(last).onPrev());
    expect(result.current.preferredSiblings).toEqual(['first', 'other']);
});
