# Lumo

## Quick Start

### Enable Performance Monitor

**Keyboard Shortcut (Easiest):** Press **`Cmd + Shift + P`** (Mac) or **`Ctrl + Shift + P`** (Windows/Linux)

**Or via console:**

```javascript
localStorage.setItem('lumo_debug_perf', 'true');
```

You'll see a performance monitor in the bottom-right corner showing:

- **Tokens/sec**: Streaming speed (~chars÷4 approximation)
- **Redux/sec**: State updates per second
- **Redux updates**: Total updates this session
- **FPS**: Frames per second (Redux update rate)
- **Memory**: JS heap size in MB
- **Messages**: Total messages in Redux
- **Last token**: Time since last token (backend diagnostic)
- **Render time**: Component render time (max shown)
- **Sparkline charts**: Visual history of delays, render times, tokens/sec

### Disable Performance Monitor

Press **`Cmd/Ctrl + Shift + P`** again, or:

```javascript
localStorage.setItem('lumo_debug_perf', 'false');
```

### Progressive Rendering

**Rational**: We want smooth, continuous rendering of streaming markdown with minimal overhead!

Without this, due to how we're streaming content through, we need to re-render sections all the time. This is inefficient.

We can have a large block of markdown, but once a section is complete, e.g. a paragraph or a code block, we don't need to render it again. We can split the sections so that they are memoized and don't need to be re-rendered each time, improving performance in terms of memory and reducing computational overhead per update.

```typescript
// 3 blocks being rendered
<MarkdownBlock key="para-abc123" content="Paragraph 1" isStreaming={false} />  // Complete
<MarkdownBlock key="para-def456" content="Paragraph 2" isStreaming={false} />  // Complete
<MarkdownBlock key="streaming"   content="Paragraph 3|" isStreaming={true} />  // Incomplete
```

#### On Every Token Update

**Token arrives**: `"Paragraph 3 continues|"`

**React reconciliation**:

1. **Block 1** (`key="para-abc123"`):

    ```typescript
    prev.content = "Paragraph 1"
    next.content = "Paragraph 1"
    → contentEqual = true → shouldSkipRender = true → ✅ SKIP
    ```

2. **Block 2** (`key="para-def456"`):

    ```typescript
    prev.content = "Paragraph 2"
    next.content = "Paragraph 2"
    → contentEqual = true → shouldSkipRender = true → ✅ SKIP
    ```

3. **Block 3** (`key="streaming"`):
    ```typescript
    prev.content = "Paragraph 3|"
    next.content = "Paragraph 3 continues|"
    → contentEqual = FALSE → shouldSkipRender = false → ✅ RE-RENDER!
    ```

**Result**: Only the incomplete block re-renders and re-parses through Markdown!

#### The Markdown Component

```tsx
<Markdown remarkPlugins={plugins} components={{ code: CodeBlock }}>
    {content} {/* Content changes → Markdown re-parses → Updates display */}
</Markdown>
```

#### What Happens During Re-render

1. **Markdown parser** runs on new content
2. **Syntax highlighting** applied to code blocks
3. **DOM updates** with new formatted content
4. **Browser renders** the changes

#### Example Flow

**Frame 1**: `"```python\ndef hello"`

- Markdown sees incomplete code block
- Renders as: ` ```python\ndef hello ` (raw, no closing backticks)

**Frame 2**: `"```python\ndef hello()\n```"`

- Markdown sees complete code block
- Renders with syntax highlighting: `def hello()` (colorful!)

**Frame 3**: `"```python\ndef hello():\n    return 'world'\n```"`

- Markdown re-parses
- Updates syntax highlighting: full function highlighted

## Answer happiness feedback

`LumoHappinessPrompt` enables the inline five-point survey for signed-in users on eligible completed answers. Register its `Config` variant with a JSON payload:

```json
{
    "survey": "baseline-v1",
    "surveyArm": "baseline",
    "oneIn": 100,
    "cooldownHours": 3,
    "maxPrompts": 1,
    "periodHours": 24
}
```

Numeric settings omitted from an otherwise valid configuration use these defaults. Both labels are required; malformed JSON, unknown settings or invalid supplied values suppress polling. `oneIn` and `maxPrompts` must be positive integers, `periodHours` finite and positive, and `cooldownHours` finite and nonnegative. Sampling is random per eligible answer. Prompts share timestamp history on the device across surveys and same-account tabs; the selected configuration supplies the rolling window, cap and cooldown. For example, use `maxPrompts: 1, periodHours: 48` for one per 48 hours, or `maxPrompts: 2, periodHours: 24` for two per 24 hours. Showing a prompt consumes the allowance even when dismissed. Polling is skipped if timestamp storage fails. Local state stores timestamps only. Browser UTC epoch timestamps measure elapsed hours, without midnight resets.

Replace the old `maxPromptsPerDay` setting with `maxPrompts` and `periodHours` before rollout. Old payloads with that key or without survey labels suppress polling.

`survey` and `surveyArm` are required, nonblank strings of at most 100 characters. Invalid or missing labels suppress polling. They are sent as `Survey` and `SurveyArm` in the feedback API, identifying the survey and its assigned arm, including rating-only submissions. The selected configuration is captured at answer completion and retained through display and submission. A recent answer may first show its poll when revisited in the same session; reloaded history has no cached completion assignment. Sampling frequency is not sent as feedback metadata.

Regenerated answers and Ghost chats are excluded. Stopped and empty answers remain eligible. New polls wait while the browser is hidden or reports offline. Scores 1–3 open “Tell us more” immediately, even on first use, without an invitation or intro. Canceling or closing sends the score without draft text or messages. Submitting details sends one combined record with the score, category and shared content. Full conversation sharing starts unchecked. The permanent notice explains that submitting shares the current pair; checking the box adds a separate explanation of wider sharing. Scores 4 and 5 submit directly and show inline thanks on success. Saves are silent and repeated taps are disabled. Failure shows explicit Retry/Dismiss, without a poll-specific automatic retry loop. Ordinary thumbs remain visible and independent of the poll. After a failed combined submission, closing the dialog sends nothing automatically; an explicit inline Retry resends the same combined record. Existing shared API rate-limit/authentication handling remains; retries are not server-deduplicated. A pending low score is finalized without details on browser tab hiding, page exit, leaving the chat or sending another message, and the poll is hidden. Exit delivery uses a best-effort `keepalive` request. No second fallback starts after an attempted submission or while one is in flight; closing an unfinished dialog never includes its draft. No rating/comment linking API is used.

Participation counts use `lumo-happiness-prompt-event` with `eventType: shown | answered`, `survey` and `surveyArm` only. `shown` requires positive viewport intersection in a visible tab; `answered` counts the first emoji selection, independently of saving or canceling. The bounded in-memory completion cache prevents duplicate counts on remount/revisit and retries. These events require both the **default-off `LumoHappinessPromptTelemetry` flag** and existing telemetry consent/initialization. Leave that flag disabled until measurement/privacy review is complete. Compare shown and answered for this same telemetry-enabled population; successfully saved feedback is a separate dataset. Frequency timestamps are independent, and cross-device limits remain follow-up work.

Deploy Slim-API support for optional `Source: HappinessPrompt`, `Rating: 1–5`, `Survey` and `SurveyArm` before enabling the flag. Existing sentiment values remain available. Feedback carries the generation request's feature flags; the survey configuration itself is excluded from generation flags because it does not affect the answer and its JSON can exceed metadata limits.

### Targeting experiment and control groups in Unleash

Use strategy-specific `Config` variant payloads to increase sampling equally for experiment and control users. For example, enable `LumoSomeExperimentalFeature` for a 5% gradual rollout with group ID `experiment-x-v1` and stable user stickiness. Configure these ordered gradual-rollout strategies on `LumoHappinessPrompt`, using the same group ID, stickiness and audience constraints:

| Order | Rollout | `survey`          | `surveyArm` | `oneIn` |
| ----- | ------- | ----------------- | ----------- | ------- |
| 1     | 5%      | `experiment-x-v1` | `treatment` | 5       |
| 2     | 10%     | `experiment-x-v1` | `control`   | 5       |
| 3     | 100%    | `baseline-v1`     | `baseline`  | 100     |

Give each strategy one `Config` variant at 100% weight. For the first strategy, its JSON payload is:

```json
{
    "survey": "experiment-x-v1",
    "surveyArm": "treatment",
    "oneIn": 5,
    "cooldownHours": 3,
    "maxPrompts": 1,
    "periodHours": 24
}
```

The first matching strategy supplies the variant: the first 5% receive the experimental feature and treatment survey; the additional 5% within the 10% rollout receive the control survey. The remainder receive the baseline survey. Keep the same cooldown and cap in every payload. Use an identifier consistently supplied by the deployed feature-flag service, such as `userId`; verify cohort membership and strategy-variant support in the target environment before rollout.

A shared group ID correlates selection; it does not create a dependency between flags. Update both configurations together when changing or disabling the experiment, and use a new survey ID when changing the experiment definition. The labels describe the survey assignment; generation feature flags record which features were enabled for the rated answer. Other experiments can use additional ordered strategies, with priority deciding which survey a user receives when eligible for several.
