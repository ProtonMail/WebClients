/**
 * The Lumo iOS and Android apps load web pages in a web view whose user agent contains `ProtonLumo/`.
 * Store rules forbid offering web purchases there, so credit top-ups and balance management are hidden.
 */
export const isLumoNativeMobileApp = (userAgent: string = navigator.userAgent): boolean =>
    userAgent.includes('ProtonLumo/');
