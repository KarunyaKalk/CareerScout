// Shared by server and client components (no "use client"/"server-only").
export function claudeCodeCommand(mcpUrl: string, token: string) {
  return `claude mcp add --transport http careerscout ${mcpUrl} --header "Authorization: Bearer ${token}"`;
}
