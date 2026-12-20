// The GitHub security audit lives in the mobile repo's supabase/functions/_shared (vendored at src/vendor/aegis-checks) so the
// easy-checks Edge Function and the browser run identical code.
export {
  FIXABLE_GITHUB_CHECKS,
  buildGitHubFix,
  evaluateGitHubSecurity,
  fetchGitHubSecurityPayload,
  githubHeaders,
  openGitHubFixPr,
  rateLimitMessage,
  toBase64Utf8,
} from '@/vendor/aegis-checks/githubSecurityAudit';
export type {
  FixFile,
  GitHubSecurityCheckId,
  GitHubSecurityPayload,
} from '@/vendor/aegis-checks/githubSecurityAudit';
