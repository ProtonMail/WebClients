import { c } from 'ttag';

import { Input } from '@proton/atoms/Input/Input';
import Checkbox from '@proton/components/components/input/Checkbox';
import Radio from '@proton/components/components/input/Radio';
import clsx from '@proton/utils/clsx';

import type { OnboardingSurveyAnswers } from '../../../api/onboardingSurvey';
import type { SurveyQuestion } from '../survey/questions';

export const getSurveyTitleId = (question: SurveyQuestion) => `post-signup-survey-title-${question.id}`;

interface Props {
    question: SurveyQuestion;
    answers: OnboardingSurveyAnswers | undefined;
    /** Answers to merge in the form */
    onChange: (answers: OnboardingSurveyAnswers) => void;
}

/** The options of any question: radios for a single choice, checkboxes for a multiple choice */
export const SurveyOptions = ({ question, answers, onChange }: Props) => {
    const choices = question.getChoices();
    const { values, detail } = question.get(answers);
    const isSingleChoice = question.max === 1;

    const handleToggle = (option: string, checked: boolean) => {
        let next = values.filter((value) => value !== option);
        if (isSingleChoice) {
            next = [option];
        } else if (checked) {
            // Ticking the exclusive option clears the others, ticking any other one clears it
            next = option === question.exclusive ? [option] : [...next.filter((v) => v !== question.exclusive), option];
        }
        // A single choice starts with an empty free text, a multiple choice keeps the one already typed
        onChange(question.set(next, isSingleChoice ? '' : detail));
    };

    return (
        <>
            <div
                className="flex flex-column gap-2 mb-2"
                role={isSingleChoice ? 'radiogroup' : 'group'}
                aria-labelledby={getSurveyTitleId(question)}
            >
                {question.options.map((option) => {
                    const { title, subtitle, placeholder } = choices[option];
                    const checked = values.includes(option);
                    const props = {
                        id: `post-signup-survey-${question.id}-${option}`,
                        name: question.id,
                        className: 'flex flex-nowrap items-start py-3 px-4 w-full',
                        checked,
                    };
                    const label = (
                        <span className="flex flex-column flex-1">
                            <span className="text-semibold">{title}</span>
                            {subtitle && <span className="color-weak text-sm">{subtitle}</span>}
                        </span>
                    );

                    return (
                        <div
                            key={option}
                            className={clsx('rounded-lg border', checked ? 'border-primary' : 'border-norm')}
                            // Selected: a second pixel of border, without moving the options below
                            style={
                                checked
                                    ? {
                                          boxShadow: 'inset 0 0 0 1px var(--interaction-norm)',
                                          backgroundColor:
                                              'color-mix(in srgb, var(--interaction-norm) 6%, transparent)',
                                      }
                                    : undefined
                            }
                        >
                            {isSingleChoice ? (
                                <Radio {...props} onChange={() => handleToggle(option, true)}>
                                    {label}
                                </Radio>
                            ) : (
                                <Checkbox
                                    {...props}
                                    disabled={!checked && values.length >= question.max}
                                    onChange={(event) => handleToggle(option, event.target.checked)}
                                >
                                    {label}
                                </Checkbox>
                            )}
                            {checked && placeholder !== undefined && (
                                <div className="px-4 pb-3">
                                    <Input
                                        autoFocus
                                        placeholder={placeholder}
                                        maxLength={250}
                                        value={detail}
                                        onChange={(event) => onChange(question.set(values, event.target.value))}
                                        aria-label={title}
                                    />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            <p className="color-weak text-sm mt-0 mb-0">{c('Info')
                .t`Survey answers are not end-to-end encrypted, please do not share any sensitive information.`}</p>
        </>
    );
};
