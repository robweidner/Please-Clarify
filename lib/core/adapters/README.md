# Harness adapters

One question list, six places to answer it. Each adapter turns `QuestionSpec[]` (see `../types.ts`) into the interactive UI of one harness and turns the result back into an `AnswersMap`.

Two rules hold for every adapter:

1. Options stay clickable. A question never becomes a block of text.
2. The person can always type their own answer ("Other").

The code is TypeScript under the MIT license. It has no dependencies.

| Harness | Compile | Parse | Native UI |
| --- | --- | --- | --- |
| `web` | `normalizeQuestions()` | built into `/a/[id]` | Stepped cards on the answer page |
| `mcp-elicitation` | `compileMcpElicitation()` | `parseMcpElicitationResult()` | MCP form elicitation (SEP-1330 enum schemas) |
| `claude-code` | `compileClaudeCode()` | `parseClaudeAnswer()` | `AskUserQuestion` |
| `codex` | `compileCodex()` | `parseCodexAnswer()` | `request_user_input` |
| `grok-bot` | `compileGrokBot()` | `buildGrokAnswer()` | Card payload and prompt for the bot |
| `slack` | `compileSlack()` | `parseSlackMessageAction()`, `parseSlackViewSubmission()` | Block Kit message or modal |

`compileForHarness(harness, grill)` calls the correct adapter. `grill` is the object the API returns: `question` and `options`, or `questions`, or both.

```ts
import { compileForHarness, parseClaudeAnswer } from "@/lib/core/adapters";
import { normalizeQuestions } from "@/lib/core/types";

const { calls } = compileForHarness("claude-code", grill); // one AskUserQuestion input per call
const answers = parseClaudeAnswer(normalizeQuestions(grill), toolResult.answers);
```

## What each harness limits

| Harness | Limit | What the adapter does |
| --- | --- | --- |
| MCP elicitation | Flat schema, primitives and enums only | One property per question, plus an optional `<id>_other` text property. Single-select uses `oneOf` with `const` and `title`. Multi-select uses `type: "array"` with `items.anyOf`. `"__other__"` is one of the choices. The schema sets no `default`, so a person cannot accept a recommendation that they did not choose. |
| Claude Code | 1 to 4 questions per call, header of 12 characters, 2 to 4 options | Splits into several calls. Moves extra options into the question text. Claude Code adds "Other" itself. |
| Codex | 3 questions per call, 2 to 3 options, no multi-select | Splits into several calls. The client supplies Other. A multi-select question asks the person to list their picks under Other, and the parser maps that text back to option labels. |
| Grok Bot | No published card format | Emits self-describing JSON and a prompt. The prompt requires a button for each choice and an "Other (type your own)" button. If the bot cannot show buttons, it sends the answer page link. The asker's text goes into the prompt only as JSON inside a `<card_data>` block, after every instruction. `compileGrokBot()` rejects a reply address that is not https on the trusted host (default `grillthem.app`). With the default host, the answer page link may also be on `pleaseclarify.com`, where the hosted service puts the answer page of a Please Clarify clarification. The reply address may not. Self-hosted callers pass their configured host as the third argument to `compileGrokBot()` or `compileForHarness()`. |
| Slack | 75 characters per button or option, 25 elements per actions block | Uses positions (`opt:2`) as values, so a shortened label cannot change an answer. One question becomes a message with buttons and an "Other…" button. Several become a modal with `dispatch_action` selects. Call `buildSlackModalWithOther()` with `view.state.values` and pass the result to `views.update`. |

The Slack adapter never puts the answer token in a block or in `private_metadata`. Keep the token on your server and find it by `request_id`.

## Tests

```bash
node --import ./lib/core/adapters/ts-resolve.mjs --test lib/core/adapters/adapters.test.ts
# or
npx tsx --test lib/core/adapters/adapters.test.ts
```

`ts-resolve.mjs` is a test helper. It lets plain Node resolve the imports that have no file extension.
