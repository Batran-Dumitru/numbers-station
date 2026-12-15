rm -rf .1claw
set -a; . ./.env; set +a
numbers() { node src/cli.ts "$@"; }
agent-a() { ONECLAW_AGENT_API_KEY=$SENDER_KEY node src/cli.ts "$@"; }
agent-b() { ONECLAW_AGENT_API_KEY=$RECEIVER_KEY node src/cli.ts "$@"; }
