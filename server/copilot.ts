import {
  BuiltInAgent,
  CopilotRuntime,
  createCopilotEndpointSingleRoute,
  InMemoryAgentRunner,
} from "@copilotkit/runtime/v2";
import { resolveRequestUser } from "./auth";

function resolveModelSpec(): string {
  if (process.env.COPILOTKIT_MODEL) return process.env.COPILOTKIT_MODEL;
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  return model.includes("/") ? model : `openai/${model}`;
}

const defaultAgent = new BuiltInAgent({
  model: resolveModelSpec(),
  prompt:
    "You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.",
});

const runtime = new CopilotRuntime({
  agents: {
    default: defaultAgent,
  },
  runner: new InMemoryAgentRunner(),
  identifyUser: async (req) => {
    const user = await resolveRequestUser(req);
    if (!user) {
      throw new Error("Unauthorized");
    }
    return { id: user.id, name: user.name };
  },
});

const copilotApp = createCopilotEndpointSingleRoute({
  runtime,
  basePath: "/api/copilotkit",
});

export async function handleCopilotRequest(req: Request): Promise<Response> {
  return copilotApp.fetch(req);
}
