/**
 * Lumo API documentation spec — extend this file as new endpoints and models ship.
 * UI copy is composed in components; structural data lives here.
 * Code examples use plain HTTP (curl, requests, fetch, reqwest), not a Lumo SDK.
 */
import type { ToolName } from '@proton/lumo-api-client/types-api';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type EndpointStatus = 'ga' | 'beta';

export type CodeLang = 'curl' | 'python' | 'typescript' | 'rust';

export type ChatExampleVariant = 'basic' | 'tool_call' | 'custom_tools';

type ServerToolCategory = 'data' | 'image';

export interface ApiDocServerTool {
    name: ToolName;
    category: ServerToolCategory;
    /** Plain text; components apply i18n where needed */
    description: string;
    /** Arguments the model sends when calling the tool */
    input: string;
}

interface ApiDocParameter {
    name: string;
    type: string;
    required: boolean;
    /** Plain text; components apply i18n where needed */
    description: string;
    default?: string;
}

export interface ApiDocEndpoint {
    id: string;
    method: HttpMethod;
    /** Path segment after base URL, e.g. "/chat/completions" */
    path: string;
    status: EndpointStatus;
    openaiCompatible?: boolean;
    description: string;
    parameters?: ApiDocParameter[];
    /** Single request sample; chat completions use `chatExamples` instead */
    examples?: Record<CodeLang, string>;
}

export interface ApiDocEndpointGroup {
    id: string;
    endpoints: ApiDocEndpoint[];
}

export interface LumoApiDocsSpec {
    /** Shown in overview and used to build example request URLs */
    apiBaseUrl: string;
    endpointGroups: ApiDocEndpointGroup[];
    serverTools: ApiDocServerTool[];
    /** A user message sending an image that the image tools can refer to by ID */
    imageMessageExample: string;
    /** Keys match ChatExampleVariant */
    chatExamples: Record<ChatExampleVariant, Record<CodeLang, string>>;
    authExamples: Record<CodeLang, string>;
}

const LUMO_CODE_DOWNLOAD_URL = 'https://lumo.protondownload.com/code/latest/';

export const LUMO_CODE_INSTALL_COMMAND_UNIX = `curl -fsSL ${LUMO_CODE_DOWNLOAD_URL}install.sh | sh`;

export const LUMO_CODE_INSTALL_COMMAND_WINDOWS = `irm ${LUMO_CODE_DOWNLOAD_URL}install.ps1 | iex`;

export const LUMO_API_DOCS_SPEC: LumoApiDocsSpec = {
    apiBaseUrl: 'https://lumo-api.proton.me/v1',
    endpointGroups: [
        {
            id: 'chat',
            endpoints: [
                {
                    id: 'ep-chat-completions',
                    method: 'POST',
                    path: '/chat/completions',
                    status: 'ga',
                    openaiCompatible: true,
                    description:
                        'Send a list of messages and get a completion. Supports streaming, tool calls, vision and multi-turn conversations. Works with the OpenAI chat completions schema: change the base URL and header.',
                    parameters: [
                        {
                            name: 'model',
                            type: 'string',
                            required: true,
                            description: 'Model ID: `lumo-lite` or `lumo-max`.',
                        },
                        {
                            name: 'reasoning_effort',
                            type: 'string',
                            required: false,
                            description:
                                '`none`, `medium`, `high` or `max`. Not every model supports every level; `none` always turns reasoning off.',
                            default: 'none',
                        },
                        {
                            name: 'messages',
                            type: 'array',
                            required: true,
                            description:
                                'Conversation history as a list of `{role, content}` objects. Roles: `system`, `user`, `assistant`, and `tool` for the results of your own functions. `content` is a string, or a list of `text` and `image_url` parts to send images as base64 data URLs.',
                        },
                        {
                            name: 'stream',
                            type: 'boolean',
                            required: false,
                            description: 'Stream tokens as server-sent events.',
                            default: 'false',
                        },
                        {
                            name: 'tools',
                            type: 'array',
                            required: false,
                            description:
                                'Tools the model may use, up to 256. Server-side tools run by Lumo are enabled by name, e.g. `{"name": "web_search"}`. Your own functions use the OpenAI shape `{"type": "function", "function": {name, description, parameters}}`. Both kinds can be mixed.',
                        },
                        {
                            name: 'tool_choice',
                            type: 'string | object',
                            required: false,
                            description:
                                '`auto`, `none`, `required`, or `{"type": "function", "function": {"name": "..."}}` to force one function.',
                            default: 'auto',
                        },
                        {
                            name: 'response_format',
                            type: 'object',
                            required: false,
                            description:
                                '`{"type": "json_object"}` for valid JSON, or `{"type": "json_schema", "json_schema": {"name": "...", "schema": {...}}}` to force the output to match a JSON Schema.',
                        },
                        {
                            name: 'max_tokens',
                            type: 'integer',
                            required: false,
                            description: "Maximum tokens in the completion. Defaults to the model's output limit.",
                        },
                    ],
                },
            ],
        },
        {
            id: 'models',
            endpoints: [
                {
                    id: 'ep-models-list',
                    method: 'GET',
                    path: '/models',
                    status: 'ga',
                    description:
                        'Lists the models available in the API, with task affinities and context window sizes. No parameters.',
                    examples: {
                        curl: `curl https://lumo-api.proton.me/v1/models \\
  -H "Authorization: Bearer $LUMO_API_KEY"`,
                        python: `import os
import requests

r = requests.get(
    "https://lumo-api.proton.me/v1/models",
    headers={"Authorization": "Bearer " + os.environ["LUMO_API_KEY"]},
    timeout=30,
)
r.raise_for_status()
print(r.json())`,
                        typescript: `const res = await fetch("https://lumo-api.proton.me/v1/models", {
  headers: { "Authorization": "Bearer " + process.env.LUMO_API_KEY! },
});
console.log(await res.json());`,
                        rust: `use reqwest::Client;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let res = Client::new()
        .get("https://lumo-api.proton.me/v1/models")
        .header("Authorization", format!("Bearer {}", std::env::var("LUMO_API_KEY")?))
        .send()
        .await?;
    println!("{}", res.text().await?);
    Ok(())
}`,
                    },
                },
            ],
        },
    ],
    serverTools: [
        {
            name: 'web_search',
            category: 'data',
            description: 'Searches the web and returns results with sources.',
            input: 'query',
        },
        {
            name: 'web_extract',
            category: 'data',
            description: 'Reads the content of web pages.',
            input: 'query, urls',
        },
        {
            name: 'weather',
            category: 'data',
            description: 'Current weather and forecast for a place.',
            input: 'location: {city, country_code} or {lat, lon}',
        },
        {
            name: 'stock',
            category: 'data',
            description: 'Stock quote and recent price history.',
            input: 'symbol, days?',
        },
        {
            name: 'cryptocurrency',
            category: 'data',
            description: 'Cryptocurrency price.',
            input: 'symbol, currency',
        },
        {
            name: 'proton_info',
            category: 'data',
            description: 'Answers questions about Proton products.',
            input: '—',
        },
        {
            name: 'generate_image',
            category: 'image',
            description: 'Creates an image from a text description.',
            input: 'prompt, negative_prompt?, output_format?, seed?',
        },
        {
            name: 'edit_image',
            category: 'image',
            description: 'Changes one or more images in the conversation.',
            input: 'image (image IDs), prompt, cfg_scale?, seed?',
        },
        {
            name: 'describe_image',
            category: 'image',
            description: 'Answers a question about an image in the conversation.',
            input: 'image_id, question?',
        },
    ],
    imageMessageExample: `{
  "role": "user",
  "content": [
    {
      "type": "text",
      "text": "Make the sky in this photo a sunset.\\n<lumo-image id=\\"photo-1\\" />"
    },
    { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,/9j/4AAQSkZJRg..." } }
  ]
}`,
    chatExamples: {
        basic: {
            curl: `curl https://lumo-api.proton.me/v1/chat/completions \\
  -H "Authorization: Bearer $LUMO_API_KEY" \\
  -H 'Content-Type: application/json' \\
  -d '{
    "model": "lumo-lite",
    "messages": [{"role": "user", "content": "Explain quantum entanglement."}]
  }'`,
            python: `import os
import requests

url = "https://lumo-api.proton.me/v1/chat/completions"
headers = {
    "Authorization": "Bearer " + os.environ["LUMO_API_KEY"],
    "Content-Type": "application/json",
}
payload = {
    "model": "lumo-lite",
    "messages": [{"role": "user", "content": "Explain quantum entanglement."}],
}
r = requests.post(url, headers=headers, json=payload, timeout=120)
r.raise_for_status()
print(r.json()["choices"][0]["message"]["content"])`,
            typescript: `const url = "https://lumo-api.proton.me/v1/chat/completions";
const response = await fetch(url, {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + process.env.LUMO_API_KEY!,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "lumo-lite",
    messages: [{ role: "user", content: "Explain quantum entanglement." }],
  }),
});
if (!response.ok) throw new Error("HTTP " + response.status);
const data = await response.json();
console.log(data.choices[0].message.content);`,
            rust: `use reqwest::Client;
use serde_json::json;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::new();
    let res = client
        .post("https://lumo-api.proton.me/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", std::env::var("LUMO_API_KEY")?))
        .header("Content-Type", "application/json")
        .json(&json!({
            "model": "lumo-lite",
            "messages": [{"role": "user", "content": "Explain quantum entanglement."}]
        }))
        .send()
        .await?;
    let body: serde_json::Value = res.json().await?;
    println!(
        "{}",
        body["choices"][0]["message"]["content"].as_str().unwrap_or("")
    );
    Ok(())
}`,
        },
        tool_call: {
            curl: `curl https://lumo-api.proton.me/v1/chat/completions \\
  -H "Authorization: Bearer $LUMO_API_KEY" \\
  -H 'Content-Type: application/json' \\
  -d '{
    "model": "lumo-lite",
    "messages": [{"role": "user", "content": "What is the weather in Geneva?"}],
    "tools": [{"name": "weather"}, {"name": "web_search"}]
  }'`,
            python: `import os
import requests

url = "https://lumo-api.proton.me/v1/chat/completions"
headers = {
    "Authorization": "Bearer " + os.environ["LUMO_API_KEY"],
    "Content-Type": "application/json",
}
payload = {
    "model": "lumo-lite",
    "messages": [{"role": "user", "content": "What is the weather in Geneva?"}],
    # Server-side tools: Lumo runs them and answers in the same request
    "tools": [{"name": "weather"}, {"name": "web_search"}],
}
r = requests.post(url, headers=headers, json=payload, timeout=120)
r.raise_for_status()
print(r.json()["choices"][0]["message"]["content"])`,
            typescript: `const url = "https://lumo-api.proton.me/v1/chat/completions";
const response = await fetch(url, {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + process.env.LUMO_API_KEY!,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "lumo-lite",
    messages: [{ role: "user", content: "What is the weather in Geneva?" }],
    // Server-side tools: Lumo runs them and answers in the same request
    tools: [{ name: "weather" }, { name: "web_search" }],
  }),
});
if (!response.ok) throw new Error("HTTP " + response.status);
const data = await response.json();
console.log(data.choices[0].message.content);`,
            rust: `use reqwest::Client;
use serde_json::json;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::new();
    let res = client
        .post("https://lumo-api.proton.me/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", std::env::var("LUMO_API_KEY")?))
        .header("Content-Type", "application/json")
        .json(&json!({
            "model": "lumo-lite",
            "messages": [{"role": "user", "content": "What is the weather in Geneva?"}],
            "tools": [{"name": "weather"}, {"name": "web_search"}]
        }))
        .send()
        .await?;
    let body: serde_json::Value = res.json().await?;
    println!(
        "{}",
        body["choices"][0]["message"]["content"].as_str().unwrap_or("")
    );
    Ok(())
}`,
        },
        custom_tools: {
            curl: `curl https://lumo-api.proton.me/v1/chat/completions \\
  -H "Authorization: Bearer $LUMO_API_KEY" \\
  -H 'Content-Type: application/json' \\
  -d '{
    "model": "lumo-max",
    "messages": [{"role": "user", "content": "Find things to do in Paris and add them to my list"}],
    "tools": [
      {"name": "web_search"},
      {
        "type": "function",
        "function": {
          "name": "add_to_list",
          "description": "Add items to the user'"'"'s list",
          "parameters": {"type": "object", "properties": {"items": {"type": "array", "items": {"type": "string"}}}}
        }
      }
    ]
  }'`,
            python: `import json
import os
import requests

url = "https://lumo-api.proton.me/v1/chat/completions"
headers = {
    "Authorization": "Bearer " + os.environ["LUMO_API_KEY"],
    "Content-Type": "application/json",
}
tools = [
    {"name": "web_search"},  # run by Lumo
    {  # run by your code
        "type": "function",
        "function": {
            "name": "add_to_list",
            "description": "Add items to the user's list",
            "parameters": {
                "type": "object",
                "properties": {"items": {"type": "array", "items": {"type": "string"}}},
            },
        },
    },
]
messages = [{"role": "user", "content": "Find things to do in Paris and add them to my list"}]

for _ in range(10):
    r = requests.post(url, headers=headers, json={"model": "lumo-max", "messages": messages, "tools": tools}, timeout=300)
    r.raise_for_status()
    choice = r.json()["choices"][0]
    messages.append(choice["message"])
    if choice["finish_reason"] != "tool_calls":
        print(choice["message"]["content"])
        break
    for call in choice["message"]["tool_calls"]:
        items = json.loads(call["function"]["arguments"])["items"]
        # ... add items to the user's list here ...
        messages.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps({"added": len(items)})})`,
            typescript: `const url = "https://lumo-api.proton.me/v1/chat/completions";
const tools = [
  { name: "web_search" }, // run by Lumo
  {
    // run by your code
    type: "function",
    function: {
      name: "add_to_list",
      description: "Add items to the user's list",
      parameters: { type: "object", properties: { items: { type: "array", items: { type: "string" } } } },
    },
  },
];
const messages: any[] = [{ role: "user", content: "Find things to do in Paris and add them to my list" }];

for (let round = 0; round < 10; round++) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + process.env.LUMO_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: "lumo-max", messages, tools }),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const { choices } = await response.json();
  messages.push(choices[0].message);
  if (choices[0].finish_reason !== "tool_calls") {
    console.log(choices[0].message.content);
    break;
  }
  for (const call of choices[0].message.tool_calls) {
    const { items } = JSON.parse(call.function.arguments);
    // ... add items to the user's list here ...
    messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ added: items.length }) });
  }
}`,
            rust: `use reqwest::Client;
use serde_json::{json, Value};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::new();
    let tools = json!([
        {"name": "web_search"},
        {
            "type": "function",
            "function": {
                "name": "add_to_list",
                "description": "Add items to the user's list",
                "parameters": {"type": "object", "properties": {"items": {"type": "array", "items": {"type": "string"}}}}
            }
        }
    ]);
    let mut messages = vec![json!({"role": "user", "content": "Find things to do in Paris and add them to my list"})];

    for _ in 0..10 {
        let body: Value = client
            .post("https://lumo-api.proton.me/v1/chat/completions")
            .header("Authorization", format!("Bearer {}", std::env::var("LUMO_API_KEY")?))
            .json(&json!({"model": "lumo-max", "messages": messages, "tools": tools}))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let choice = body["choices"][0].clone();
        messages.push(choice["message"].clone());
        if choice["finish_reason"] != "tool_calls" {
            println!("{}", choice["message"]["content"].as_str().unwrap_or(""));
            break;
        }
        for call in choice["message"]["tool_calls"].as_array().into_iter().flatten() {
            let args: Value = serde_json::from_str(call["function"]["arguments"].as_str().unwrap_or("{}"))?;
            let added = args["items"].as_array().map_or(0, |items| items.len());
            // ... add items to the user's list here ...
            messages.push(json!({"role": "tool", "tool_call_id": call["id"], "content": json!({"added": added}).to_string()}));
        }
    }
    Ok(())
}`,
        },
    },
    authExamples: {
        curl: `curl https://lumo-api.proton.me/v1/chat/completions \\
  -H "Authorization: Bearer $LUMO_API_KEY" \\
  -H 'Content-Type: application/json' \\
  -d '{"model": "lumo-lite", "messages": [{"role": "user", "content": "Hello"}]}'`,
        python: `import os
import requests

# Send your API key on every request (never commit it to source control)
r = requests.post(
    "https://lumo-api.proton.me/v1/chat/completions",
    headers={
        "Authorization": "Bearer " + os.environ["LUMO_API_KEY"],
        "Content-Type": "application/json",
    },
    json={
        "model": "lumo-lite",
        "messages": [{"role": "user", "content": "Hello"}],
    },
    timeout=120,
)
r.raise_for_status()
print(r.json())`,
        typescript: `const res = await fetch("https://lumo-api.proton.me/v1/chat/completions", {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + process.env.LUMO_API_KEY!,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "lumo-lite",
    messages: [{ role: "user", content: "Hello" }],
  }),
});
console.log(await res.json());`,
        rust: `use reqwest::Client;
use serde_json::json;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::new();
    let res = client
        .post("https://lumo-api.proton.me/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", std::env::var("LUMO_API_KEY")?))
        .header("Content-Type", "application/json")
        .json(&json!({
            "model": "lumo-lite",
            "messages": [{"role": "user", "content": "Hello"}]
        }))
        .send()
        .await?;
    println!("{}", res.text().await?);
    Ok(())
}`,
    },
};
