#!/bin/sh
# Fake `claude -p`: swallows stdin, prints a --output-format json envelope whose result is $FAKE_REPLY.
cat >/dev/null
if [ -n "$FAKE_FAIL" ]; then echo "boom" >&2; exit 1; fi
if [ -n "$FAKE_SLEEP" ]; then sleep "$FAKE_SLEEP"; fi
# FAKE_COUNTER (a file path) + FAKE_FIRST_REPLY: the first call answers with FAKE_FIRST_REPLY, later calls with FAKE_REPLY.
if [ -n "$FAKE_COUNTER" ]; then
  n=$(cat "$FAKE_COUNTER" 2>/dev/null || echo 0); echo $((n+1)) > "$FAKE_COUNTER"
  if [ "$n" = "0" ]; then FAKE_REPLY="$FAKE_FIRST_REPLY"; export FAKE_REPLY; fi
fi
node -e 'process.stdout.write(JSON.stringify({result: process.env.FAKE_REPLY ?? "", is_error: false}))'
