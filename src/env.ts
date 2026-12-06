import { ENV_PREFIX } from "./brand.js";

/** Value of the DOCTO_<name> environment variable (the prefix is ENV_PREFIX). */
export function envVar(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env[`${ENV_PREFIX}_${name}`];
}
