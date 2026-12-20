// Which settings have a "Back to…" button in their sidebar. AccountSidebar shows the button from this list, and the
// account app's privateBoot.ts uses it to show the button's skeleton before the first paint. That runs in a blocking
// <head> script, so keep this file free of imports: slugHelper alone would make the script 8 times bigger.

/** Settings slugs (`APPS_CONFIGURATION[app].settingsSlug`) of the apps whose settings have a back button */
export const sidebarBackButtonSlugs = [
    'mail',
    'calendar',
    'drive',
    'pass',
    'docs',
    'wallet',
    'meet',
    'lumo',
    'translate',
];

/** Whether the settings at `pathname`, with or without a `/u/<localID>` prefix, have a back button */
export const getHasSidebarBackButton = (pathname: string) => {
    const slug = /^(?:\/u\/\d+)?\/([^/]+)/.exec(pathname)?.[1];
    return !!slug && sidebarBackButtonSlugs.includes(slug);
};
