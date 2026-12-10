const getClient = () => {
    const {
        navigator: { standalone, userAgent },
    } = window as any;
    const lowercaseUserAgent = userAgent.toLowerCase();
    const safari = /safari/.test(lowercaseUserAgent);
    const ios = /iphone|ipod|ipad/.test(lowercaseUserAgent);

    if (ios && typeof (window as any)?.webkit?.messageHandlers?.iOS !== 'undefined') {
        if (!standalone && safari) {
            // browser
        } else if (standalone && !safari) {
            // standalone
        } else if (!standalone && !safari) {
            // uiwebview
            return 'ios';
        }
    }

    if (typeof (window as any)?.AndroidInterface !== 'undefined') {
        return 'android';
    }

    if ((window as any).chrome && (window as any).chrome.webview) {
        return 'webview';
    }

    return 'web';
};

const broadcast = <T>(message: T) => {
    const client = getClient();

    const serialized = JSON.stringify(message);

    switch (client) {
        case 'ios': {
            (window as any)?.webkit?.messageHandlers?.iOS?.postMessage?.(serialized);
            break;
        }

        case 'android': {
            (window as any)?.AndroidInterface?.dispatch?.(serialized);
            break;
        }

        case 'webview': {
            // WebView2 (Windows apps) gets the raw object, not the JSON string: existing consumers (VPN, captcha) read it via WebMessageAsJson
            (window as any).chrome.webview.postMessage(message);
            break;
        }

        case 'web': {
            window.parent.postMessage(serialized, '*');
            break;
        }

        default:
    }
};

export const isWebView = getClient() !== 'web';

export default broadcast;
