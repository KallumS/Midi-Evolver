#!/bin/sh
# The device's tests, for tools/test.sh: what failed, then one line that counts them.
out=$(node --test --test-reporter=tap "$(dirname "$0")/test_device.js" 2>&1); rc=$?
[ $rc = 0 ] || printf '%s\n' "$out" | grep -A25 '^ *not ok' | sed 's/^ *not ok/FAIL/'
printf '%s passed, %s failed\n' "$(printf '%s\n' "$out" | sed -n 's/^# pass //p')" "$(printf '%s\n' "$out" | sed -n 's/^# fail //p')"
exit $rc
