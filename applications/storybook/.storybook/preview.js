import { BrowserRouter as Router } from 'react-router-dom';

import ModalsChildren from '@proton/components/containers/modals/Children';
import ModalsProvider from '@proton/components/containers/modals/Provider';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { APPS } from '@proton/shared/lib/constants';
import ThemeProvider from '@proton/theme/ThemeProvider';
import { PROTON_DEFAULT_THEME, PROTON_THEMES_MAP, getThemes } from '@proton/theme/themes';

import storybookTheme from './theme';

import '../src/app/index.scss';

const colorSchemes = ['default', 'ui-alias', 'ui-note', 'ui-password', 'ui-login'];
const themes = getThemes(true);

/** @type { import('@storybook/react-webpack5').Preview } */
const preview = {
    globalTypes: {
        theme: {
            name: 'Theme',
            description: 'Proton theme, globally applied to stories',
            defaultValue: PROTON_THEMES_MAP[PROTON_DEFAULT_THEME].label,
            toolbar: {
                icon: 'paintbrush',
                items: themes.map(({ label }) => label),
                showName: true,
                title: 'Theme',
                dynamicTitle: true,
            },
        },
        scheme: {
            name: 'Color Scheme',
            description: 'Pass specific color schemes',
            defaultValue: 'default',
            toolbar: {
                icon: 'paintbrush',
                items: colorSchemes.map((label) => label),
                showName: true,
                title: 'Scheme',
                dynamicTitle: true,
            },
        },
        motion: {
            name: 'Motion',
            description: 'Simulates the reduced motion preference, globally applied to stories',
            defaultValue: 'full',
            toolbar: {
                icon: 'lightning',
                items: [
                    { value: 'full', title: 'Reduced motion: false', icon: 'lightning' },
                    { value: 'reduced', title: 'Reduced motion: on', icon: 'lightningoff' },
                ],
                title: 'Reduced motion',
                dynamicTitle: true,
            },
        },
    },
    decorators: [
        (Story, context) => {
            document.body.classList.toggle('feature-animations-off', context.globals.motion === 'reduced');

            return <Story />;
        },
        (Story, context) => {
            const { theme: themeGlobal } = context.globals;

            const identifier = themes.find((theme) => theme.label === themeGlobal)?.identifier;

            const initialTheme = identifier || PROTON_DEFAULT_THEME;

            return (
                <Router>
                    <ThemeProvider initial={initialTheme} appName={APPS.PROTONMAIL}>
                        <NotificationsProvider>
                            {context.parameters.standaloneModalStack ? (
                                <>
                                    <NotificationsChildren />
                                    <Story />
                                </>
                            ) : (
                                <ModalsProvider>
                                    <NotificationsChildren />
                                    <ModalsChildren />
                                    <Story />
                                </ModalsProvider>
                            )}
                        </NotificationsProvider>
                    </ThemeProvider>
                </Router>
            );
        },
        (Story, context) => {
            return (
                <div className={context.globals.scheme}>
                    <Story />
                </div>
            );
        },
    ],
    parameters: {
        viewMode: 'docs',
        actions: { argTypesRegex: '^on[A-Z].*' },
        controls: { expanded: true },
        docs: {
            theme: storybookTheme,
            codePanel: true,
        },
        previewTabs: {
            canvas: { hidden: true },
        },
        options: {
            storySort: {
                order: [
                    'Introduction',
                    'Changelog',
                    'Core Concepts',
                    ['Typography', 'Colors', 'Icons'],
                    'Components',
                    'CSS Utilities',
                    ['Colors', 'Columns', 'Flexbox', '*'],
                ],
                method: 'alphabetical',
                locales: 'en-US',
            },
        },
    },
};

export default preview;
