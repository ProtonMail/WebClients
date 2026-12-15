import { isSearchResultTool, parseSearchResults } from './search-results';

describe('parseSearchResults', () => {
    it('parses results and drops entries without a url', () => {
        const result = JSON.stringify({
            results: [
                { title: 'Reset password', url: 'https://proton.me/support/reset-password', description: 'How to' },
                { title: 'No url', description: 'Dropped' },
                { title: 'Empty url', url: '', description: 'Dropped' },
            ],
            total_count: 3,
        });

        expect(parseSearchResults(result)).toEqual({
            results: [
                { title: 'Reset password', url: 'https://proton.me/support/reset-password', description: 'How to' },
            ],
            total_count: 3,
        });
    });

    it('parses the text listing of proton_info', () => {
        const listing = [
            'query: custom domain',
            'total_count: 2',
            '- How to use a custom domain with Proton Mail | Proton (https://proton.me/support/custom-domain)',
            '  description: # How to use a custom domain with Proton Mail',
            'Reading',
            '',
            'You can create email addresses with your own domain name in Proton Mail, such as `you@yourdomain.com`.',
            '- A custom domain, such as yourdomain.com',
            '- A paid Proton Mail plan',
            '- Custom domain from Namecheap | Proton (https://proton.me/support/custom-domain-namecheap)',
            '  description: # Namecheap',
            '',
            '2\\. Enter your domain name and click Next.',
            '',
            'Add your domain to your Proton Mail account, then verify it so Proton knows it is yours.',
        ].join('\n');

        expect(parseSearchResults(JSON.stringify({ type: 'ProtonInfo', result: listing }))).toEqual({
            total_count: 2,
            results: [
                {
                    title: 'How to use a custom domain with Proton Mail',
                    url: 'https://proton.me/support/custom-domain',
                    description:
                        'You can create email addresses with your own domain name in Proton Mail, such as you@yourdomain.com.',
                },
                {
                    title: 'Custom domain from Namecheap',
                    url: 'https://proton.me/support/custom-domain-namecheap',
                    description:
                        'Add your domain to your Proton Mail account, then verify it so Proton knows it is yours.',
                },
            ],
        });
    });

    it('returns null for content that is not a search result', () => {
        expect(parseSearchResults('not json')).toBeNull();
        expect(parseSearchResults(JSON.stringify({ status: 'ok' }))).toBeNull();
        expect(parseSearchResults('null')).toBeNull();
    });
});

describe('isSearchResultTool', () => {
    it('matches web_search and proton_info only', () => {
        expect(isSearchResultTool('web_search')).toBe(true);
        expect(isSearchResultTool('proton_info')).toBe(true);
        expect(isSearchResultTool('weather')).toBe(false);
        expect(isSearchResultTool(undefined)).toBe(false);
    });
});
