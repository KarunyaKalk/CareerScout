import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolveConnectorToken } from "@/lib/connectors";
import { createMcpServer } from "@/lib/mcp/server";

// Remote MCP endpoint (Streamable HTTP, stateless, JSON responses).
// Auth: "Authorization: Bearer <connector token>" created on /dashboard/connect.
// Each request resolves the token to a user and builds a fresh server bound to
// that user, so it works on serverless hosts (Vercel) with no session state.

export const maxDuration = 30;

function jsonRpcError(status: number, code: number, message: string, headers: HeadersInit = {}) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function unauthorized(description: string) {
  return jsonRpcError(401, -32001, `Unauthorized: ${description}`, {
    "WWW-Authenticate": `Bearer realm="careerscout", error="invalid_token", error_description="${description}"`,
  });
}

export async function POST(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return unauthorized("missing bearer token");

  const userId = await resolveConnectorToken(match[1]);
  if (!userId) return unauthorized("invalid or revoked token");

  const server = createMcpServer(userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

// Stateless server: no standalone SSE stream and no sessions to delete.
function methodNotAllowed() {
  return jsonRpcError(405, -32000, "Method not allowed. Use POST.", { Allow: "POST" });
}
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
