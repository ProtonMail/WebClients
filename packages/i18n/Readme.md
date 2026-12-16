# Proton I18N

A CLI to manage translations - validation - extraction

We use [ttag](https://github.com/ttag-org/ttag) for our React projects and [angular-gettext](https://github.com/rubenv/angular-gettext) for our [WebClient](https://github.com/ProtonMail/WebClient).

## Commands

```sh
$ npx proton-i18n help
Usage: $ proton-i18n <command>
Available commands:
  - validate <type>
      To validate the translations, check if we have contexts
        - type: default (default) validate we don't have missing context
        - type: lint-functions check if we use the right format for ttag

  - extract <type>
      Extract all translations from the projet
      - type: default (app) extract translations from the app and reactComponents + shared
      - type: reactComponents extract only translations from react-components
      - type: shared extract only translations from proton-shared
```

## Translator comments

`ttag extract` turns a `translator:` comment into a `#.` note above the string in the template. It attaches the comment only when the comment comes right before the statement, the variable declaration (not an exported one) or the JSX `{…}` block that holds the `c()` call. Anywhere else, the comment is dropped without a warning, and lint does not catch it.

### Do

```tsx
<dt>
    {
        // translator: "Apply to" is a label followed, on a new line, by a list of users
        c('Label').t`Apply to`
    }
</dt>

<dt>{/* translator: "Apply to" is a label followed, on a new line, by a list of users */ c('Label').t`Apply to`}</dt>
```

```ts
// translator: number of groups, e.g. "2 groups"
const countGroups = (count: number) => c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

export const countUsers = (count: number) => {
    // translator: number of users, e.g. "3 users"
    return c('Info').ngettext(msgid`${count} user`, `${count} users`, count);
};

const labels = {
    // translator: button that saves a new gateway
    create: c('Action').t`Create gateway`,
};
```

### Don't

These comments are dropped:

```tsx
{
    /* translator: "Apply to" is a label followed, on a new line, by a list of users */
}
<dt>{c('Label').t`Apply to`}</dt>;
```

```ts
const countGroups = (count: number) =>
    // translator: number of groups, e.g. "2 groups"
    c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

// translator: number of users, e.g. "3 users"
export const countUsers = (count: number) => c('Info').ngettext(msgid`${count} user`, `${count} users`, count);

const ranges = [/* translator: a chart range covering the last 24 hours */ c('Action').t`24h`];
```

### Check

To check a file without a build, extract it and look for a `#.` line above each commented `msgid`:

```sh
packages/i18n/node_modules/.bin/ttag extract -o /tmp/check.pot path/to/File.tsx
```

## How to setup ?

You need to have a file `.env` inside the directory `<project>/env/`.

```sh
I18N_TEMPLATE_FILE:<FILE SOURCE TO UPLOAD TO CROWDIN>
```

You don't need these key if you don't manage crowdin, for extraction and validation we won't need them.

- `I18N_TEMPLATE_FILE`: Default value -> `po/template.pot`

> We need this key to detect the project as we require some custom code for it.

## Tests

`$ npm test`
