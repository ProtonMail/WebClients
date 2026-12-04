import { Route, Switch } from 'react-router-dom';

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import noop from '@proton/utils/noop';

import { render } from '../../utils/tests/render';
import { SortFilter } from '../Item/Filters/Sort';
import { TypeFilter } from '../Item/Filters/Type';
import { MenuActions } from '../Menu/Sidebar/MenuActions';
import { useNavigationFilters } from '../Navigation/NavigationFilters';
import { getLocalPath, pushSettingsRoute } from '../Navigation/routing';
import { PasswordHistoryActionsContext } from '../Password/PasswordHistoryActionsContext';
import { HeaderSettings } from './HeaderSettings';

const ItemListFilters = () => {
    const { filters, setFilters } = useNavigationFilters();

    return (
        <>
            <TypeFilter items={[]} value={filters.type} onChange={(type) => setFilters({ type })} />
            <SortFilter value={filters.sort} hasSearch={false} onChange={(sort) => setFilters({ sort })} />
        </>
    );
};

const App = () => (
    <Switch>
        <Route path={getLocalPath('settings')}>
            <PasswordHistoryActionsContext.Provider value={{ add: noop, clear: noop, open: noop, remove: noop }}>
                <HeaderSettings interactive onLock={noop} onLogout={noop} />
            </PasswordHistoryActionsContext.Provider>
        </Route>
        <Route>
            <MenuActions onLogout={noop} />
            <ItemListFilters />
        </Route>
    </Switch>
);

const selectFilter = async (current: string, option: RegExp) => {
    await userEvent.click(screen.getByTitle(current));
    await userEvent.click(await screen.findByRole('button', { name: option }));
};

describe('HeaderSettings', () => {
    /** Desktop opened Settings with `window.location.search`, empty under
     * its hash history: the list filters reset on close (IDTEAM-6848) */
    test('Sort and type filters survive opening and closing Settings', async () => {
        const { history } = render(<App />, { core: { openSettings: (page) => pushSettingsRoute(history, page) } });

        await selectFilter('All', /^Logins/);
        await selectFilter('Most recent', /^Alphabetical$/);

        await userEvent.click(screen.getByTitle('More options'));
        await userEvent.click(await screen.findByRole('button', { name: 'General' }));
        await screen.findByRole('heading', { name: 'Settings' });

        await userEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(await screen.findByTitle('Logins')).toBeDefined();
        expect(screen.getByTitle('Alphabetical')).toBeDefined();
    });
});
