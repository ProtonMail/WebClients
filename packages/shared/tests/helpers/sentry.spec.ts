import type { ErrorEvent, EventHint } from '@sentry/types/types/event';

import { APPS, type APP_NAMES, VPN_HOSTNAME } from '../../lib/constants';
import type { ProtonConfig } from '../../lib/interfaces/config';

vi.mock('@sentry/browser', () => ({
    Integrations: { Breadcrumbs: vi.fn() },
    addBreadcrumb: vi.fn(),
    captureException: vi.fn(),
    configureScope: vi.fn((cb: any) => cb({ setTag: vi.fn() })),
    init: vi.fn(),
    makeFetchTransport: vi.fn(),
    captureMessage: vi.fn(),
    startInactiveSpan: vi.fn(),
}));

const {
    isProduction,
    redactSensitiveString,
    getSentryTunnelOptions,
    setSentryEnabled,
    default: initSentry,
} = await import('../../lib/helpers/sentry');
const { init } = await import('@sentry/browser');

describe('isProduction', () => {
    it('should recognize production subdomains', () => {
        expect(isProduction('account.proton.me')).toEqual(true);
        expect(isProduction('mail.proton.me')).toEqual(true);
        expect(isProduction('drive.proton.me')).toEqual(true);
        expect(isProduction('pass.proton.me')).toEqual(true);
        expect(isProduction('wallet.proton.me')).toEqual(true);
        expect(isProduction(VPN_HOSTNAME)).toEqual(true);
        expect(isProduction('account.protonvpn.com')).toEqual(true);
    });
});

describe('sentry beforeSend', () => {
    const getBeforeSend = (APP_NAME: APP_NAMES = APPS.PROTONDRIVE) => {
        initSentry({
            config: { SENTRY_DSN: 'https://key@sentry/1', APP_NAME } as ProtonConfig,
            sentryConfig: { host: 'drive.proton.me', release: '1.0.0', environment: 'proton.me' },
            setupIgnore: () => false,
        });
        const options = vi.mocked(init).mock.calls.at(-1)?.[0];
        if (!options?.beforeSend) {
            throw new Error('beforeSend was not registered');
        }
        return (event: ErrorEvent, hint: EventHint = {}) => options.beforeSend!(event, hint) as ErrorEvent | null;
    };

    it('redacts a literal hash in the request URL', () => {
        const beforeSend = getBeforeSend();
        const event = { request: { url: 'https://drive.proton.me/urls/TBYS1295RG#secretpass' } } as ErrorEvent;
        expect(beforeSend(event)?.request?.url).toEqual('https://drive.proton.me/urls/TBYS1295RG#[Filtered]');
    });

    it('redacts a URL-encoded hash (%23) in the request URL', () => {
        const beforeSend = getBeforeSend();
        const event = { request: { url: 'https://drive.proton.me/urls/TBYS1295RG%23secretpass' } } as ErrorEvent;
        expect(beforeSend(event)?.request?.url).toEqual('https://drive.proton.me/urls/TBYS1295RG#[Filtered]');
    });

    it('redacts a hash in the event message', () => {
        const beforeSend = getBeforeSend();
        const event = { message: 'Failed to load https://drive.proton.me/urls/TBYS1295RG#secretpass' } as ErrorEvent;
        expect(beforeSend(event)?.message).toEqual('Failed to load https://drive.proton.me/urls/TBYS1295RG#[Filtered]');
    });

    it('redacts personal data in the request URL, headers, message, contexts and tags', () => {
        const beforeSend = getBeforeSend();
        const event = {
            message: 'Lookup failed for jane@proton.me',
            request: {
                url: 'https://account.proton.me/reset?Username=jane#token',
                headers: { Referer: 'https://account.proton.me/u/0#secret' },
            },
            contexts: { lookup: { email: 'jane@proton.me' } },
            tags: { address: 'jane@proton.me' },
        } as unknown as ErrorEvent;

        expect(beforeSend(event)).toMatchObject({
            message: 'Lookup failed for [Filtered]',
            request: {
                url: 'https://account.proton.me/reset?Username=[Filtered]#[Filtered]',
                headers: { Referer: 'https://account.proton.me/u/0#[Filtered]' },
            },
            contexts: { lookup: { email: '[Filtered]' } },
            tags: { address: '[Filtered]' },
        });
    });

    it('redacts a URL-encoded hash in navigation breadcrumbs', () => {
        const beforeSend = getBeforeSend();
        const event = {
            breadcrumbs: [
                {
                    category: 'navigation',
                    data: {
                        from: 'https://drive.proton.me/urls/AAA%23secretpass',
                        to: 'https://drive.proton.me/urls/BBB%23secretpass',
                    },
                },
            ],
        } as unknown as ErrorEvent;
        const result = beforeSend(event);
        expect(result?.breadcrumbs?.[0].data?.from).toEqual('https://drive.proton.me/urls/AAA#[Filtered]');
        expect(result?.breadcrumbs?.[0].data?.to).toEqual('https://drive.proton.me/urls/BBB#[Filtered]');
    });

    it('redacts query params from navigation breadcrumbs', () => {
        const beforeSend = getBeforeSend();
        const event = {
            breadcrumbs: [
                {
                    category: 'navigation',
                    data: {
                        from: '/doc?mode=open&linkId=abc&email=someone%40protonmail.com',
                        to: '/u/1/doc?mode=open&linkId=abc&email=someone%40protonmail.com',
                    },
                },
            ],
        } as unknown as ErrorEvent;
        const result = beforeSend(event);
        expect(result?.breadcrumbs?.[0].data?.from).toEqual('/doc?mode=[Filtered]&linkId=[Filtered]&email=[Filtered]');
        expect(result?.breadcrumbs?.[0].data?.to).toEqual(
            '/u/1/doc?mode=[Filtered]&linkId=[Filtered]&email=[Filtered]'
        );
    });

    it('redacts query params in fetch breadcrumbs, including the underlying data.url', () => {
        const beforeSend = getBeforeSend();
        const event = {
            breadcrumbs: [
                {
                    category: 'fetch',
                    data: {
                        url: 'https://drive.proton.me/api/core/v4/keys/all?Email=someone%40proton.me&InternalOnly=1',
                    },
                },
            ],
        } as unknown as ErrorEvent;
        const result = beforeSend(event);
        expect(result?.breadcrumbs?.[0].data?.url).toEqual(
            'https://drive.proton.me/api/core/v4/keys/all?Email=[Filtered]&InternalOnly=[Filtered]'
        );
        expect(result?.breadcrumbs?.[0].message).toEqual(
            'https://drive.proton.me/api/core/v4/keys/all?Email=[Filtered]&InternalOnly=[Filtered]'
        );
    });

    describe('DOM breadcrumbs built from the element', () => {
        const getBeforeBreadcrumb = () => {
            getBeforeSend();
            const options = vi.mocked(init).mock.calls.at(-1)?.[0];
            if (!options?.beforeBreadcrumb) {
                throw new Error('beforeBreadcrumb was not registered');
            }
            return (event: unknown, category = 'ui.click') =>
                options.beforeBreadcrumb!({ category, message: 'original' }, { event } as any)?.message;
        };

        afterEach(() => {
            document.body.innerHTML = '';
        });

        const el = (tag: string, attributes: Record<string, string> = {}, ...children: Element[]) => {
            const element = document.createElement(tag);
            for (const [name, value] of Object.entries(attributes)) {
                element.setAttribute(name, value);
            }
            element.append(...children);
            return element;
        };

        it('masks a value holding a quote, a bracket and the element separator', () => {
            const button = document.createElement('button');
            button.className = 'item-a11y-activator';
            button.setAttribute('aria-label', 'Q4 "plan"] > notes.txt');
            button.setAttribute('type', 'button');
            expect(getBeforeBreadcrumb()({ target: button })).toEqual(
                'button.item-a11y-activator[aria-label="[Filtered]"][type="button"]'
            );
        });

        it('masks a value holding the next attribute selector', () => {
            const button = document.createElement('button');
            button.setAttribute('aria-label', 'a"][type="x');
            button.setAttribute('title', 'b"][name="secret');
            expect(getBeforeBreadcrumb()({ target: button })).toEqual(
                'button[aria-label="[Filtered]"][title="[Filtered]"]'
            );
        });

        it('builds a normal row click with its ancestors, id and classes', () => {
            const img = el('img', { alt: 'pic' });
            el(
                'div',
                {},
                el('div', { id: 'l', class: 'a' }, el('button', { class: 'act', 'aria-label': 'Device: Jane' }, img))
            );
            expect(getBeforeBreadcrumb()({ target: img })).toEqual(
                'div > div#l.a > button.act[aria-label="[Filtered]"] > img[alt="[Filtered]"]'
            );
        });

        it('stops at five elements and at html', () => {
            document.body.innerHTML = '<div><div><div><div><div><span id="s"></span></div></div></div></div></div>';
            const span = document.getElementById('s')!;
            expect(getBeforeBreadcrumb()({ target: span })).toEqual('div > div > div > div > span#s');
            document.body.innerHTML = '';
            expect(getBeforeBreadcrumb()({ target: document.body })).toEqual('body');
            expect(getBeforeBreadcrumb()({ target: document.documentElement })).toEqual('');
        });

        it('drops ancestors past 80 characters', () => {
            const button = el('button', { class: 'y'.repeat(30), 'aria-label': 'n' });
            el('div', {}, el('div', { class: 'x'.repeat(60) }, button));
            expect(getBeforeBreadcrumb()({ target: button })).toEqual(
                `button.${'y'.repeat(30)}[aria-label="[Filtered]"]`
            );
        });

        it('accepts the element itself instead of an event', () => {
            const button = document.createElement('button');
            button.setAttribute('aria-label', 'secret');
            expect(getBeforeBreadcrumb()(button)).toEqual('button[aria-label="[Filtered]"]');
        });

        it('fails closed when the target is not an element', () => {
            const beforeBreadcrumb = getBeforeBreadcrumb();
            expect(beforeBreadcrumb({ target: window })).toEqual('<unknown>');
            expect(beforeBreadcrumb(undefined)).toEqual('<unknown>');
            expect(beforeBreadcrumb({ target: null })).toEqual('<unknown>');
        });

        it('fails closed when reading the element throws', () => {
            const target = {
                tagName: 'BUTTON',
                getAttribute: () => {
                    throw new Error('boom');
                },
            };
            expect(getBeforeBreadcrumb()({ target })).toEqual('<unknown>');
        });

        it('leaves other breadcrumb categories alone', () => {
            const button = document.createElement('button');
            expect(getBeforeBreadcrumb()({ target: button }, 'console')).toEqual('original');
        });
    });

    describe('DOM breadcrumbs', () => {
        const redactUiMessage = (message: string, category = 'ui.click') => {
            const beforeSend = getBeforeSend();
            const event = { breadcrumbs: [{ category, message }] } as unknown as ErrorEvent;
            return beforeSend(event)?.breadcrumbs?.[0].message;
        };

        it('filters the aria-label of a Drive row activator', () => {
            expect(
                redactUiMessage(
                    'div.file-browser-list-item > button.item-a11y-activator[aria-label="Device: Jane\'s MacBook"][type="button"]'
                )
            ).toEqual(
                'div.file-browser-list-item > button.item-a11y-activator[aria-label="[Filtered]"][type="button"]'
            );
        });

        it('filters aria-label, name, title and alt on any element and keeps type', () => {
            expect(
                redactUiMessage(
                    'span[title="tax-return.pdf"] > img.thumb[alt="holiday.jpg"] > input[type="checkbox"][name="Jane Doe"]'
                )
            ).toEqual(
                'span[title="[Filtered]"] > img.thumb[alt="[Filtered]"] > input[type="checkbox"][name="[Filtered]"]'
            );
        });

        it('filters every attribute of the same element', () => {
            expect(redactUiMessage('a[aria-label="Open report.pdf"][name="x"][title="report.pdf"][alt="y"]')).toEqual(
                'a[aria-label="[Filtered]"][name="[Filtered]"][title="[Filtered]"][alt="[Filtered]"]'
            );
        });

        it('filters a value holding quotes and brackets followed by the next attribute', () => {
            expect(redactUiMessage('button[aria-label="a"] b"]["x > y.txt"][type="button"]')).toEqual(
                'button[aria-label="[Filtered]"][type="button"]'
            );
        });

        it('filters an unterminated value to the end of the message (defensive)', () => {
            expect(redactUiMessage('div > button[aria-label="Folder: Private st')).toEqual(
                'div > button[aria-label="[Filtered]"]'
            );
        });

        it('filters other ui categories such as ui.input', () => {
            expect(redactUiMessage('input.field[name="jane"][title="Jane"]', 'ui.input')).toEqual(
                'input.field[name="[Filtered]"][title="[Filtered]"]'
            );
        });

        it('leaves selectors without user-data attributes unchanged', () => {
            expect(redactUiMessage('div.main > button#submit.button[type="submit"]')).toEqual(
                'div.main > button#submit.button[type="submit"]'
            );
        });

        it('does not touch attribute-like text in other categories', () => {
            expect(redactUiMessage('[title="kept"]', 'console')).toEqual('[title="kept"]');
        });
    });

    it('redacts a URL-encoded password from exception messages', () => {
        const beforeSend = getBeforeSend();
        const event = {
            exception: {
                values: [{ value: 'Error fetching https://drive.proton.me/urls/TBYS1295RG%23secretpasswd' }],
            },
        } as unknown as ErrorEvent;
        expect(beforeSend(event)?.exception?.values?.[0].value).toEqual(
            'Error fetching https://drive.proton.me/urls/TBYS1295RG#[Filtered]'
        );
    });

    it('redacts anything after a literal hash in exception messages, regardless of content or path', () => {
        const beforeSend = getBeforeSend();
        const event = {
            exception: {
                values: [{ value: 'Error at https://drive.proton.me/some/other/path#anything-at-all' }],
            },
        } as unknown as ErrorEvent;
        expect(beforeSend(event)?.exception?.values?.[0].value).toEqual(
            'Error at https://drive.proton.me/some/other/path#[Filtered]'
        );
    });

    it('keeps the code of a minified Lexical error in exception messages', () => {
        const beforeSend = getBeforeSend();
        const event = {
            exception: {
                values: [{ value: 'Minified Lexical error #131; visit https://lexical.dev/docs/error?code=131' }],
            },
        } as unknown as ErrorEvent;
        expect(beforeSend(event)?.exception?.values?.[0].value).toEqual('Minified Lexical error #131[Filtered]');
    });

    const lexicalError =
        'Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text for the full message or use the non-minified dev environment for full errors and additional helpful warnings.';
    const lexicalErrorWithArgs =
        'Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text';

    it.each([APPS.PROTONDOCS, APPS.PROTONDOCSEDITOR])(
        'keeps the arguments of a minified Lexical error everywhere in %s events',
        (appName) => {
            const beforeSend = getBeforeSend(appName);
            const event = {
                message: lexicalError,
                exception: { values: [{ value: lexicalError }] },
                breadcrumbs: [{ category: 'console', message: lexicalError }],
                extra: { error: lexicalError },
            } as unknown as ErrorEvent;

            expect(beforeSend(event)).toMatchObject({
                message: lexicalErrorWithArgs,
                exception: { values: [{ value: lexicalErrorWithArgs }] },
                breadcrumbs: [{ message: lexicalErrorWithArgs }],
                extra: { error: lexicalErrorWithArgs },
            });
        }
    );

    it.each([APPS.PROTONDRIVE, APPS.PROTONMAIL, APPS.PROTONMEET])(
        'keeps only the code of a minified Lexical error in %s events',
        (appName) => {
            const beforeSend = getBeforeSend(appName);
            const event = { exception: { values: [{ value: lexicalError }] } } as unknown as ErrorEvent;

            expect(beforeSend(event)?.exception?.values?.[0].value).toEqual('Minified Lexical error #211[Filtered]');
        }
    );
});

describe('redactSensitiveString()', () => {
    it('redacts anything after a hash', () => {
        expect(redactSensitiveString('https://drive.proton.me/urls/TBYS1295RG#s3cr3t-p4ssw0rd')).toBe(
            'https://drive.proton.me/urls/TBYS1295RG#[Filtered]'
        );
    });

    it('redacts anything after an encoded hash', () => {
        expect(redactSensitiveString('GET https://drive.proton.me/urls/TBYS1295RG%23s3cr3t')).toBe(
            'GET https://drive.proton.me/urls/TBYS1295RG#[Filtered]'
        );
    });

    it('redacts email query parameters', () => {
        expect(redactSensitiveString('https://account.proton.me/api/keys/all?email=someone@example.com&Page=0')).toBe(
            'https://account.proton.me/api/keys/all?email=[Filtered]&Page=0'
        );
    });

    it('redacts every query parameter value and keeps the key casing', () => {
        expect(redactSensitiveString('/api/core/v4/users/available?Name=jane&Username=x&Email=c@d.com')).toBe(
            '/api/core/v4/users/available?Name=[Filtered]&Username=[Filtered]&Email=[Filtered]'
        );
    });

    it('keeps the values of allowlisted query parameters', () => {
        expect(redactSensitiveString('?Page=2&PageSize=50&Name=jane&ParseDomain=1')).toBe(
            '?Page=2&PageSize=50&Name=[Filtered]&ParseDomain=1'
        );
    });

    it('keeps the checkout query parameters', () => {
        expect(redactSensitiveString('?plan=mail2022&cycle=12&currency=EUR&coupon=BLACK&lastName=Doe')).toBe(
            '?plan=mail2022&cycle=12&currency=EUR&coupon=BLACK&lastName=[Filtered]'
        );
    });

    it('redacts a query parameter value that contains spaces', () => {
        expect(redactSensitiveString('?Name=Jane Doe&Page=1')).toBe('?Name=[Filtered]&Page=1');
    });

    it('stops redacting a query parameter value at the end of the line', () => {
        expect(redactSensitiveString('Fetching /api/core/v4/foo?Bar=1 failed\n    at load (index.js:1:2)')).toBe(
            'Fetching /api/core/v4/foo?Bar=[Filtered]\n    at load (index.js:1:2)'
        );
    });

    it('leaves optional chaining in error text alone', () => {
        expect(redactSensitiveString('Error: a?.b=1')).toBe('Error: a?.b=1');
    });

    it('redacts query parameters with a malformed encoded key', () => {
        expect(redactSensitiveString('?%E0%A4%A=jane')).toBe('?%E0%A4%A=[Filtered]');
    });

    it('redacts the username and token of a reset link', () => {
        expect(redactSensitiveString('/api/core/v4/reset/jane.doe/123456?x=1')).toBe(
            '/api/core/v4/reset/[Filtered]/[Filtered]?x=[Filtered]'
        );
    });

    it('redacts the token and code of a verification link', () => {
        expect(redactSensitiveString('/api/core/v4/verification/email/abcToken/123456')).toBe(
            '/api/core/v4/verification/email/[Filtered]'
        );
    });

    it('keeps the separators between email addresses', () => {
        expect(redactSensitiveString('a@b.com,c@d.com')).toBe('[Filtered],[Filtered]');
    });

    it.each(['A', '=a%40', 'a%40'])('redacts long repetitions of %s without backtracking', (unit) => {
        const value = unit.repeat(40_000);
        const start = performance.now();

        redactSensitiveString(value);

        expect(performance.now() - start).toBeLessThan(500);
    });

    it('leaves the username recovery endpoint alone', () => {
        expect(redactSensitiveString('/api/core/v4/reset/username')).toBe('/api/core/v4/reset/username');
    });

    it('redacts email addresses in the path', () => {
        expect(redactSensitiveString('/api/calendar/v1/jane@proton.me/busy-schedule?Start=1')).toBe(
            '/api/calendar/v1/[Filtered]/busy-schedule?Start=1'
        );
    });

    it('redacts encoded email addresses', () => {
        expect(redactSensitiveString('/api/calendar/v1/jane%40proton.me/busy-schedule')).toBe(
            '/api/calendar/v1/[Filtered]/busy-schedule'
        );
    });

    it('redacts email addresses in array query parameters', () => {
        expect(redactSensitiveString('/api/core/v4/addresses/canonical?Emails[]=a@b.com&Emails[]=c@d.ch')).toBe(
            '/api/core/v4/addresses/canonical?Emails[]=[Filtered]&Emails[]=[Filtered]'
        );
    });

    it('leaves package versions, scoped packages and Safari stack frames alone', () => {
        const value = 'node_modules/@sentry/browser@8.0.0 render@https://account.proton.me/assets/index.js:1:2';

        expect(redactSensitiveString(value, { redactFragment: false })).toBe(value);
    });

    it('stops an email query parameter at the hash', () => {
        expect(redactSensitiveString('div?email=a#root', { redactFragment: false })).toBe('div?email=[Filtered]#root');
    });

    it('leaves strings without anything sensitive alone', () => {
        expect(redactSensitiveString('GET https://drive.proton.me/api/drive/volumes')).toBe(
            'GET https://drive.proton.me/api/drive/volumes'
        );
    });

    it('leaves exception messages alone', () => {
        const value = "TypeError: Cannot read properties of undefined (reading 'foo')";

        expect(redactSensitiveString(value)).toBe(value);
    });

    it('keeps the code of a minified Lexical error and redacts the rest', () => {
        expect(
            redactSensitiveString(
                'Minified Lexical error #131; visit https://lexical.dev/docs/error?code=131&v=key for the full message'
            )
        ).toBe('Minified Lexical error #131[Filtered]');
    });

    it('keeps the code of a minified React error and redacts the rest', () => {
        expect(redactSensitiveString('Minified React error #418; visit https://react.dev/errors/418 for more')).toBe(
            'Minified React error #418[Filtered]'
        );
    });

    it('redacts anything right after a minified error code', () => {
        expect(redactSensitiveString('Minified Lexical error #131secret\nhttps://drive.proton.me/urls/A#pw')).toBe(
            'Minified Lexical error #131[Filtered]'
        );
    });

    it('leaves a bare minified error code alone', () => {
        expect(redactSensitiveString('Minified React error #418')).toBe('Minified React error #418');
    });

    it('redacts everything after a hash, including a later minified error code', () => {
        expect(
            redactSensitiveString('https://drive.proton.me/urls/TBYS1295RG#secret Minified Lexical error #131 secret')
        ).toBe('https://drive.proton.me/urls/TBYS1295RG#[Filtered]');
    });

    it('redacts a hash that only looks like a minified error code', () => {
        expect(redactSensitiveString('Minified Lexical error #secret')).toBe('Minified Lexical error #[Filtered]');
    });

    describe('with keepLexicalErrorArgs', () => {
        const redact = (value: string) => redactSensitiveString(value, { keepLexicalErrorArgs: true });

        it('keeps the code and arguments of a minified Lexical error, without the boilerplate', () => {
            expect(
                redact(
                    'Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text for the full message or use the non-minified dev environment for full errors and additional helpful warnings.'
                )
            ).toBe('Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text');
        });

        it('keeps a minified Lexical error without arguments', () => {
            expect(
                redact(
                    'Minified Lexical error #87; visit https://lexical.dev/docs/error?code=87 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.'
                )
            ).toBe('Minified Lexical error #87; visit https://lexical.dev/docs/error?code=87');
        });

        it('keeps encoded extension names and versions', () => {
            expect(
                redact(
                    'Minified Lexical error #290; visit https://lexical.dev/docs/error?code=290&v=%40lexical%2Frich-text&v=0.38.2%2Bprod.esm'
                )
            ).toBe(
                'Minified Lexical error #290; visit https://lexical.dev/docs/error?code=290&v=%40lexical%2Frich-text&v=0.38.2%2Bprod.esm'
            );
        });

        it('redacts the arguments that are not keys, types, numbers or names', () => {
            expect(
                redact(
                    'Minified Lexical error #195; visit https://lexical.dev/docs/error?code=195&v=+Detected+on+the+page&v=jane%40proton.me&v=%E0%A4&v=12'
                )
            ).toBe(
                'Minified Lexical error #195; visit https://lexical.dev/docs/error?code=195&v=[Filtered]&v=[Filtered]&v=[Filtered]&v=12'
            );
        });

        it('redacts the text around a minified Lexical error', () => {
            expect(
                redact(
                    'Failed for jane@proton.me: Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text for the full message or use the non-minified dev environment for full errors and additional helpful warnings.\nhttps://drive.proton.me/urls/A#pw'
                )
            ).toBe(
                'Failed for [Filtered]: Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text[Filtered]'
            );
        });

        it('redacts a minified Lexical error after a hash', () => {
            expect(
                redact(
                    'https://drive.proton.me/urls/A#pw Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12'
                )
            ).toBe('https://drive.proton.me/urls/A#[Filtered]');
        });

        it('keeps only the code of a minified Lexical error whose URL is not its own', () => {
            expect(redact('Minified Lexical error #211; visit https://example.com/?code=211&v=secret')).toBe(
                'Minified Lexical error #211[Filtered]'
            );
            expect(redact('Minified Lexical error #211; visit https://lexical.dev/docs/error?code=212&v=secret')).toBe(
                'Minified Lexical error #211[Filtered]'
            );
        });

        it('is ignored when keeping a hash', () => {
            expect(
                redactSensitiveString(
                    'Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12',
                    {
                        keepLexicalErrorArgs: true,
                        redactFragment: false,
                    }
                )
            ).toBe('Minified Lexical error #211; visit https://lexical.dev/docs/error?code=[Filtered]&v=[Filtered]');
        });
    });

    it('can keep a hash, for DOM selectors', () => {
        expect(redactSensitiveString('div#root > button.toolbar-button', { redactFragment: false })).toBe(
            'div#root > button.toolbar-button'
        );
    });
});

describe('getSentryTunnelOptions()', () => {
    const projectDSN = 'https://key111@sentry/111';
    const config = { SENTRY_DSN: 'https://key@sentry/62', APP_NAME: APPS.PROTONDOCS } as ProtonConfig;
    const sentryConfig = { host: 'docs.proton.me', release: '1.0.0', environment: 'proton.me' };

    afterEach(() => {
        setSentryEnabled(true);
    });

    it("sends the project's events through the tunnel on the app's host, in the app's environment", () => {
        expect(getSentryTunnelOptions(config, projectDSN, sentryConfig)).toMatchObject({
            dsn: 'https://key111@docs.proton.me/api/core/v4/reports/sentry/111',
            environment: 'proton.me',
        });
    });

    it("is undefined where the app's own client sends nothing", () => {
        expect(getSentryTunnelOptions({ ...config, SENTRY_DSN: '' }, projectDSN, sentryConfig)).toBeUndefined();
        expect(getSentryTunnelOptions(config, projectDSN, { ...sentryConfig, host: 'localhost:8080' })).toBeUndefined();
    });

    it("follows the user's crash reports setting", () => {
        const options = getSentryTunnelOptions(config, projectDSN, sentryConfig);

        expect(options?.enabled()).toBe(true);
        setSentryEnabled(false);
        expect(options?.enabled()).toBe(false);
    });

    it("redacts as the app's own client does", () => {
        const options = getSentryTunnelOptions(config, projectDSN, sentryConfig);
        const event = {
            type: undefined,
            message: 'Failed for name@example.com',
            exception: { values: [{ value: 'Failed on https://docs.proton.me/urls/ABC#secret' }] },
            contexts: { sdk: { steps: ['+10ms status connected', 'https://x.test/?token=secret'] } },
        } as ErrorEvent;

        expect(options?.beforeSend(event, {})).toEqual({
            type: undefined,
            message: 'Failed for [Filtered]',
            exception: { values: [{ value: 'Failed on https://docs.proton.me/urls/ABC#[Filtered]' }] },
            contexts: { sdk: { steps: ['+10ms status connected', 'https://x.test/?token=[Filtered]'] } },
        });
    });
});
