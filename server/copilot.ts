import {
  BuiltInAgent,
  CopilotRuntime,
  createCopilotEndpointSingleRoute,
  InMemoryAgentRunner,
} from "@copilotkit/runtime/v2";

function resolveModelSpec(): string {
  if (process.env.COPILOTKIT_MODEL) return process.env.COPILOTKIT_MODEL;
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  return model.includes("/") ? model : `openai/${model}`;
}

const hasApiKey = Boolean(
  process.env.OPENAI_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim(),
);

const defaultAgent = hasApiKey
  ? new BuiltInAgent({
      model: resolveModelSpec(),
      prompt:
        "You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.",
    })
  : new BuiltInAgent({
      model: "openai/gpt-4o-mini",
      prompt:
        "You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.",
    });

const runtime = new CopilotRuntime({
  agents: {
    default: defaultAgent,
  },
  runner: new InMemoryAgentRunner(),
  identifyUser: () => ({ id: "local-user", name: "Creator" }),
});

const copilotApp = createCopilotEndpointSingleRoute({
  runtime,
  basePath: "/api/copilotkit",
});

export async function handleCopilotRequest(req: Request): Promise<Response> {
  return copilotApp.fetch(req);
}
