#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "Usage: RMM_API_KEY=... $0 /path/to/model.gguf" >&2
  exit 2
fi
if [[ -z "${RMM_API_KEY:-}" ]]; then
  echo "Set RMM_API_KEY to an active workspace API key." >&2
  exit 2
fi

api_base="${RMM_API_BASE:-http://127.0.0.1:3000}"
file="$1"
case "${file,,}" in
  *.gguf) ;;
  *) echo "The file must have a .gguf extension." >&2; exit 2 ;;
esac

curl --fail-with-body --silent --show-error \
  --request POST \
  --header "Authorization: Bearer ${RMM_API_KEY}" \
  --form "file=@${file};type=application/octet-stream" \
  "${api_base%/}/v1/models/alpha_a/artifacts"
printf '\n'
