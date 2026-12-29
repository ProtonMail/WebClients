import dateFormattingLocale from './date-formatting-locale.js';
import deprecateClasses from './deprecate-classes.js';
import deprecateResponsiveUtilityClasses from './deprecate-responsive-utility-classes.js';
import deprecateSizingClasses from './deprecate-sizing-classes.js';
import deprecateSpacingUtilityClasses from './deprecate-spacing-utility-classes.js';
import noBooleanEntitlementComposition from './no-boolean-entitlement-composition.js';
import noPackageSelfImport from './no-package-self-import.js';
import noPaymentIdLiterals from './no-payment-id-literals.ts';
import noPlaywrightStringTag from './no-playwright-string-tag.js';
import noSingleEntitlementCondition from './no-single-entitlement-condition.js';
import noTemplateInTranslatorContext from './no-template-in-translator-context.js';
import useSubscriptionModalLoading from './use-subscription-modal-loading.js';
import validateTtagKeyAutofixWarning from './validate-ttag-key-autofix-warning.js';
import validateTtagKey from './validate-ttag-key.js';
import validateTtag from './validate-ttag.js';

export default {
    meta: {
        name: 'custom-rules',
    },
    rules: {
        'date-formatting-locale': dateFormattingLocale,
        'deprecate-classes': deprecateClasses,
        'deprecate-responsive-utility-classes': deprecateResponsiveUtilityClasses,
        'deprecate-sizing-classes': deprecateSizingClasses,
        'deprecate-spacing-utility-classes': deprecateSpacingUtilityClasses,
        'no-boolean-entitlement-composition': noBooleanEntitlementComposition,
        'no-package-self-import': noPackageSelfImport,
        'no-payment-id-literals': noPaymentIdLiterals,
        'no-playwright-string-tag': noPlaywrightStringTag,
        'no-single-entitlement-condition': noSingleEntitlementCondition,
        'no-template-in-translator-context': noTemplateInTranslatorContext,
        'use-subscription-modal-loading': useSubscriptionModalLoading,
        'validate-ttag': validateTtag,
        'validate-ttag-key': validateTtagKey,
        'validate-ttag-key-autofix-warning': validateTtagKeyAutofixWarning,
    },
};
