import { getLastValidatedToolCall } from '../../../components/Conversation/messageChain/message/getLastValidatedToolCall';
import { ASK_USER_QUESTIONS_TOOL_NAME, askUserQuestionsToolExecutor } from './askUserQuestionsTool';
import { isAskUserQuestionsToolSuccessResult, validateAskUserQuestionsToolArguments } from './validation';

const question = {
    id: 'format',
    title: 'Which format would you prefer?',
    options: [{ id: 'summary', label: 'Summary' }],
    allowMultiple: false,
};

it('accepts a missing type on the first call and supplies the choice type when the card reads it', async () => {
    const call = { id: 'call-1', name: ASK_USER_QUESTIONS_TOOL_NAME, arguments: { questions: [question] } };
    const [result] = await askUserQuestionsToolExecutor.execute([
        { ...call, arguments: JSON.stringify(call.arguments) },
    ]);

    expect(result.endTurn).toBe(true);
    expect(
        getLastValidatedToolCall(
            [
                { type: 'tool_call', content: JSON.stringify(call) },
                { type: 'tool_result', content: result.content, tool_call_id: call.id },
            ],
            ASK_USER_QUESTIONS_TOOL_NAME,
            isAskUserQuestionsToolSuccessResult,
            validateAskUserQuestionsToolArguments
        )
    ).toEqual({ id: call.id, arguments: { questions: [{ ...question, type: 'choice' }] } });
});

it.each(['free_text', null])('rejects an explicit unsupported question type %j', async (type) => {
    const [result] = await askUserQuestionsToolExecutor.execute([
        {
            id: 'call-1',
            name: ASK_USER_QUESTIONS_TOOL_NAME,
            arguments: JSON.stringify({ questions: [{ ...question, type }] }),
        },
    ]);

    expect(result.is_error).toBe(true);
    expect(JSON.parse(result.content)).toMatchObject({
        code: 'invalid_arguments',
        error: 'questions[0].type: must be "choice"',
    });
});
