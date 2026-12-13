#!/bin/bash
cd "$(dirname "$0")"
bash scripts/build-ios.sh --run
RESULT=$?
if [ "$RESULT" -ne 0 ]; then echo "Build failed. Read the message above.";read -r -p "Press Return to close...";fi
exit "$RESULT"
