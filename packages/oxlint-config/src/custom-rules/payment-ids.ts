import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { type Expression, parseSync } from 'oxc-parser';

const paymentEnums = ['PLANS', 'ADDON_NAMES'];

export function resolvePaymentIdModule(workspaceRoot: string) {
    return createRequire(join(workspaceRoot, 'packages/shared/package.json')).resolve(
        '@proton/shared/lib/payments/constants'
    );
}

/**
 * Reads the enums from the syntax tree of the constants module. Loading the TypeScript compiler to resolve them adds
 * about 100 ms to every oxlint process.
 */
export function readPaymentIds(workspaceRoot: string) {
    const file = resolvePaymentIdModule(workspaceRoot);
    const { program, errors } = parseSync(file, readFileSync(file, 'utf8'));
    if (errors.length > 0) {
        throw new Error(`Could not parse ${file}: ${errors[0].message}`);
    }

    // Filled in source order, so a member can use the enums declared above it, like `${ADDON_PREFIXES.MEMBER}-mail2022`
    const valuesByReference = new Map<string, string>();
    const evaluate = (node: Expression | null): string | undefined => {
        if (node?.type === 'Literal' && typeof node.value === 'string') {
            return node.value;
        }
        if (
            node?.type === 'MemberExpression' &&
            !node.computed &&
            node.object.type === 'Identifier' &&
            node.property.type === 'Identifier'
        ) {
            return valuesByReference.get(`${node.object.name}.${node.property.name}`);
        }
        if (node?.type === 'TemplateLiteral') {
            const values = node.expressions.map(evaluate);
            return values.includes(undefined)
                ? undefined
                : node.quasis.map((quasi, index) => `${quasi.value.cooked}${values[index] ?? ''}`).join('');
        }
    };

    const referencesById = new Map<string, string>();
    const missingEnums = new Set(paymentEnums);

    for (const statement of program.body) {
        const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
        if (declaration?.type !== 'TSEnumDeclaration') {
            continue;
        }

        const enumName = declaration.id.name;
        const isPaymentEnum = paymentEnums.includes(enumName);
        missingEnums.delete(enumName);

        for (const { id, initializer } of declaration.body.members) {
            const reference = id.type === 'Identifier' ? `${enumName}.${id.name}` : undefined;
            const value = evaluate(initializer);
            if (reference !== undefined && value !== undefined) {
                valuesByReference.set(reference, value);
                if (isPaymentEnum && value !== 'free') {
                    referencesById.set(value, reference);
                }
            } else if (isPaymentEnum) {
                throw new Error(`Could not resolve the string value of ${reference ?? `a member of ${enumName}`}`);
            }
        }
    }

    if (missingEnums.size > 0) {
        throw new Error(`Could not find ${[...missingEnums].join(', ')} in ${file}`);
    }

    return { referencesById, declarationsByFile: new Map([[file, new Set(paymentEnums)]]) };
}
