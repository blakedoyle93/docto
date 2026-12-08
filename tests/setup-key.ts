// Every test file runs with the listen key in a folder of its own (absolute, mode 0700, ours), never the real
// ~/.docto. Child processes the tests spawn inherit it. A test that needs another folder sets its own.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DOCTO_KEY_DIR = mkdtempSync(join(tmpdir(), "docto-key-"));
