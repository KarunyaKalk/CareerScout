// Shared by server and client components (no "use client"/"server-only").
export function claudeCodeCommand(mcpUrl: string, token: string) {
  return `claude mcp add --transport http careerscout ${mcpUrl} --header "Authorization: Bearer ${token}"`;
}

/** The prompt users paste into Claude to score their jobs. */
export const SCORING_PROMPT = `Use the careerscout tools to score my jobs:
1. Call get_profile to read my profile and resumes.
2. Call list_new_jobs with limit 50.
3. Score each job 1-10 for how well it fits me as a fresher (skills, role, location). Write 2-3 lines of fit_notes (strengths and gaps) and a short cover_note.
4. Save them with submit_scores.
5. Repeat steps 2-4 until list_new_jobs returns no jobs, then show me my top 5 matches.`;

export const CLAUDE_CODE_INSTALL = "curl -fsSL https://claude.ai/install.sh | bash";
export const CLAUDE_CODE_INSTALL_NPM = "npm install -g @anthropic-ai/claude-code";
