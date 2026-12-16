import type { PropsWithChildren } from 'react';
import { Router } from 'react-router-dom';

import { act, renderHook } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import { useQueryParam } from './useQueryParam';

it('keeps a consumed parameter on its route and hides it on the first render of the next route', () => {
    const history = createMemoryHistory({ initialEntries: ['/c/first?prefill=first+chat'] });
    const reads: { pathname: string; value: string | null }[] = [];
    const { result } = renderHook(
        () => {
            const value = useQueryParam('prefill');
            reads.push({ pathname: history.location.pathname, value });
            return value;
        },
        { wrapper: ({ children }: PropsWithChildren) => <Router history={history}>{children}</Router> }
    );

    expect(history.location.search).toBe('');
    expect(result.current).toBe('first chat');

    act(() => history.push('/c/second'));
    expect(reads.find(({ pathname }) => pathname === '/c/second')?.value).toBeNull();
});
