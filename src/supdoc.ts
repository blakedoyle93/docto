#!/usr/bin/env node
// Deprecated alias: the tool was renamed from supdoc to loupe. One notice on stderr, then the real CLI.
process.stderr.write("supdoc is deprecated: the command is now loupe. Run loupe instead.\n");
await import("./cli.js");
