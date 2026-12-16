import { Router } from 'react-router-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import { useIsLumoSmallScreen } from '../hooks/useIsLumoSmallScreen';
import { RightPanelProvider, useRightPanel } from '../providers/RightPanelProvider';
import { useLumoSelector } from '../redux/hooks';
import { SpaceType } from '../types';
import { LumoLayoutWithDrawer } from './LumoLayout';

vi.mock('../hooks/useIsLumoSmallScreen');
vi.mock('../components/Conversation/Header', () => ({ Header: () => null }));
vi.mock('../redux/hooks');

beforeEach(() => {
    vi.mocked(useLumoSelector).mockReturnValue({ spaceType: SpaceType.Project });
});

// Like ProjectDetailView, subscribe to panel state and recreate drawer content on render.
const ProjectLayout = ({ revision }: { revision: number }) => {
    const panel = useRightPanel();
    return (
        <LumoLayoutWithDrawer drawer={{ content: <div>{revision}</div> }}>
            <button onClick={panel.toggle}>Toggle panel</button>
            <output data-testid="panel-state">{String(panel.isOpen)}</output>
            <output data-testid="panel-motion">{panel.motion ?? 'idle'}</output>
        </LumoLayoutWithDrawer>
    );
};

it.each([true, false])('preserves the user panel choice across rerenders (small screen: %s)', (isSmallScreen) => {
    vi.mocked(useIsLumoSmallScreen).mockReturnValue({ isSmallScreen, isMediumScreen: false });
    const history = createMemoryHistory({ initialEntries: ['/projects/project'] });
    const view = (revision: number) => (
        <Router history={history}>
            <RightPanelProvider>
                <ProjectLayout revision={revision} />
            </RightPanelProvider>
        </Router>
    );
    const { rerender } = render(view(0));
    const toggle = screen.getByRole('button', { name: 'Toggle panel' });
    const panelState = screen.getByTestId('panel-state');
    const panelMotion = screen.getByTestId('panel-motion');
    const defaultOpen = !isSmallScreen;
    expect(panelState).toHaveTextContent(String(defaultOpen));
    expect(panelMotion).toHaveTextContent('idle');

    fireEvent.click(toggle);
    rerender(view(1));
    expect(panelState).toHaveTextContent(String(!defaultOpen));
    expect(panelMotion).toHaveTextContent(defaultOpen ? 'closing' : 'opening');

    fireEvent.click(toggle);
    rerender(view(2));
    expect(panelState).toHaveTextContent(String(defaultOpen));
    expect(panelMotion).toHaveTextContent(defaultOpen ? 'opening' : 'closing');
});

it.each([true, false])('restores the drawer on back and forward navigation (small screen: %s)', (isSmallScreen) => {
    vi.mocked(useIsLumoSmallScreen).mockReturnValue({ isSmallScreen, isMediumScreen: false });
    const projectPath = '/projects/project';
    const chatPath = '/c/chat';
    const history = createMemoryHistory({ initialEntries: [projectPath] });
    render(
        <Router history={history}>
            <RightPanelProvider>
                <ProjectLayout revision={0} />
            </RightPanelProvider>
        </Router>
    );
    const toggle = screen.getByRole('button', { name: 'Toggle panel' });
    const panelState = screen.getByTestId('panel-state');
    const panelMotion = screen.getByTestId('panel-motion');
    const projectDefaultOpen = !isSmallScreen;

    expect(panelState).toHaveTextContent(String(projectDefaultOpen));
    fireEvent.click(toggle);
    expect(panelState).toHaveTextContent(String(!projectDefaultOpen));

    act(() => history.push(chatPath));
    expect(panelState).toHaveTextContent('false');
    expect(panelMotion).toHaveTextContent('idle');
    fireEvent.click(toggle);
    expect(panelState).toHaveTextContent('true');

    act(() => history.push(projectPath));
    expect(panelState).toHaveTextContent(String(projectDefaultOpen));
    expect(panelMotion).toHaveTextContent('idle');

    act(() => history.goBack());
    expect(history.location.pathname).toBe(chatPath);
    expect(panelState).toHaveTextContent('true');
    expect(panelMotion).toHaveTextContent('idle');

    act(() => history.goBack());
    expect(history.location.pathname).toBe(projectPath);
    expect(panelState).toHaveTextContent(String(!projectDefaultOpen));
    expect(panelMotion).toHaveTextContent('idle');

    act(() => history.goForward());
    expect(panelState).toHaveTextContent('true');
    expect(panelMotion).toHaveTextContent('idle');
    act(() => history.goForward());
    expect(history.location.pathname).toBe(projectPath);
    expect(panelState).toHaveTextContent(String(projectDefaultOpen));
});
