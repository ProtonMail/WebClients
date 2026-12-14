import { MemoryRouter, Route, Switch, useLocation } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { buildUser } from '@proton/shared/testing/buildUser';

import { buildAccountRouterParams } from '../../../testing/buildAccountRouterParams';
import { getAccountAppRoutes } from '../routes';
import LegacySecurityRedirect from './LegacySecurityRedirect';

const vpnOnlySsoUser = buildUser({ Flags: { ...buildUser().Flags, sso: true }, Keys: [] });

const Location = () => {
    const location = useLocation();
    return <div data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</div>;
};

const setup = (url: string) => {
    const { security, dataPrivacy } = getAccountAppRoutes(buildAccountRouterParams({ user: vpnOnlySsoUser })).routes;

    render(
        <MemoryRouter initialEntries={[url]}>
            <Switch>
                <Route exact path="/mail/security">
                    <LegacySecurityRedirect
                        path="/mail"
                        security={security}
                        dataPrivacy={dataPrivacy}
                        fallback={<div>Fallback</div>}
                    />
                </Route>
            </Switch>
            <Location />
        </MemoryRouter>
    );
};

// VPN-only SSO accounts have no Security subpage, so the Security page isn't mounted for them
describe('LegacySecurityRedirect', () => {
    it('sends old links to the Data and privacy sections there', () => {
        setup('/mail/security#privacy');

        expect(screen.getByTestId('location')).toHaveTextContent('/mail/data-privacy#data-collection');
    });

    it('renders the fallback for links that have nowhere else to go', () => {
        setup('/mail/security#logs');

        expect(screen.getByText('Fallback')).toBeInTheDocument();
        expect(screen.getByTestId('location')).toHaveTextContent('/mail/security#logs');
    });
});
