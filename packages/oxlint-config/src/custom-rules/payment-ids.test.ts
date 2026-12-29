import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { readPaymentIds } from './payment-ids.ts';

let workspace: string;
let constantsFile: string;

beforeEach(() => {
    workspace = realpathSync(mkdtempSync(join(tmpdir(), 'payment-ids-')));
    const shared = join(workspace, 'packages/shared');
    mkdirSync(shared, { recursive: true });
    writeFileSync(
        join(shared, 'package.json'),
        JSON.stringify({ name: '@proton/shared', exports: { './lib/payments/constants': './constants.ts' } })
    );
    constantsFile = join(shared, 'constants.ts');
});

afterEach(() => {
    rmSync(workspace, { recursive: true, force: true });
});

it('reads literal and template values, without the free plan', () => {
    writeFileSync(
        constantsFile,
        `
        enum Prefix { Member = 'member' }
        export enum Unrelated { Count = 1, Legacy = 'unrelated' }
        export enum ADDON_NAMES { MAIL = \`\${Prefix.Member}-mail-test\` }
        export enum PLANS { FREE = 'free', /** Mail = 'comment' */ MAIL = "mail-test" }
        `
    );

    const { referencesById, declarationsByFile } = readPaymentIds(workspace);
    expect(referencesById).toEqual(
        new Map([
            ['member-mail-test', 'ADDON_NAMES.MAIL'],
            ['mail-test', 'PLANS.MAIL'],
        ])
    );
    expect(declarationsByFile).toEqual(new Map([[constantsFile, new Set(['PLANS', 'ADDON_NAMES'])]]));
});

it.each([
    ['an enum is missing', "export enum PLANS { MAIL = 'mail-test' }", 'Could not find ADDON_NAMES'],
    ['a value is not a known string', 'export enum PLANS { MAIL = getId() }', 'value of PLANS.MAIL'],
    ['the file does not parse', 'export enum PLANS {', 'Could not parse'],
])('throws when %s', (_, code, message) => {
    writeFileSync(constantsFile, code);
    expect(() => readPaymentIds(workspace)).toThrow(message);
});
