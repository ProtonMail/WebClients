# @protontech/lumo-api-client

Lumo client for websites. It sends a conversation to the Lumo API, encrypted end to end by default, and streams back the answer, the sources found by Lumo's tools and suggested follow-up questions.

It is a standalone build of the `web` entry of [`packages/lumo-api-client`](https://github.com/ProtonMail/WebClients/tree/main/packages/lumo-api-client) in the Proton web clients. It has no dependencies, and loads OpenPGP only on the first question.

## Usage

```ts
import { createLumoWebClient } from '@protontech/lumo-api-client';

const lumo = createLumoWebClient({
    baseUrl: 'https://account.proton.me/api',
    // Headers of a Proton session: `x-pm-appversion`, `x-pm-uid` and the access token
    getHeaders: () => session.headers(),
    // Server tools Lumo may call; defaults to `proton_info`, a search of Proton's own sites
    tools: ['proton_info'],
});

await lumo.ask(
    [
        { role: 'system', content: 'Answer from Proton Support articles only.' },
        { role: 'user', content: 'How do I send a password-protected email?' },
    ],
    {
        signal: controller.signal,
        onEvent: (event) => {
            switch (event.type) {
                case 'token': // a piece of the answer, as Markdown
                case 'tool_call': // Lumo started a tool, such as a search
                case 'tool_result': // the tool's sources: `{ title, url, description }`
                case 'suggested_questions': // follow-up questions
                case 'done':
                case 'error': // `timeout`, `rejected`, `harmful` or `error`
            }
        },
    }
);
```

To send requests through your own API client, for example one that already manages the session, pass `fetch`. It receives the API path prefixed with `baseUrl` and a `RequestInit` with the headers and the encrypted body, and must resolve to the streamed `Response`.

Answers cite sources with `[REF]n[/REF]` tokens; `convertRefTokensToSpans` turns them into Markdown links to `#ref-n`.

## Options

| Option             | Default           | Description                               |
| ------------------ | ----------------- | ----------------------------------------- |
| `baseUrl`          | `''`              | Origin and path of the Proton API         |
| `getHeaders`       |                   | Headers added to every request            |
| `fetch`            | global `fetch`    | Sends the requests                        |
| `tools`            | `['proton_info']` | Server tools Lumo may call; `[]` for none |
| `encrypt`          | `true`            | Encrypts the conversation and the answer  |
| `suggestQuestions` | `true`            | Asks Lumo for follow-up questions         |

## License

GPL-3.0
