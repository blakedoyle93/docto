/** Value of the LOUPE_<name> environment variable. */
export function envVar(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env[`LOUPE_${name}`];
}
