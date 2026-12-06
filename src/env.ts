// loupe reads LOUPE_* environment variables. The pre-rename SUPDOC_* names still work as a fallback.
let warned = false;

/**
 * Value of LOUPE_<name>, else the deprecated SUPDOC_<name>.
 * The first fallback read in a process writes one deprecation line to stderr; later ones are silent.
 */
export function envVar(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const now = env[`LOUPE_${name}`];
  if (now !== undefined) return now;
  const old = env[`SUPDOC_${name}`];
  if (old !== undefined && !warned) {
    warned = true;
    process.stderr.write(`SUPDOC_${name} is deprecated: SUPDOC_* environment variables are now LOUPE_*. Set LOUPE_${name} instead.\n`);
  }
  return old;
}

/** Test hook: let the next fallback read warn again. */
export function resetEnvWarning(): void {
  warned = false;
}
