#!/bin/sh
# Fake `claude -p`: swallows stdin, prints a --output-format json envelope whose result is $FAKE_REPLY.
cat >/dev/null
if [ -n "$FAKE_FAIL" ]; then echo "boom" >&2; exit 1; fi
if [ -n "$FAKE_SLEEP" ]; then sleep "$FAKE_SLEEP"; fi
node -e 'process.stdout.write(JSON.stringify({result: process.env.FAKE_REPLY ?? "", is_error: false}))'
