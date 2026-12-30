---
name: security-logging
description: Use when writing or changing code that runs agent tools, serves MCP requests, issues credentials or accepts sign-ins, so that it emits Greymatter Chain Forge compatible security logs.
---

Add one JSON line per security-relevant action, at the point where the code allows or refuses it.

- Every record: `ts` (UTC, ISO 8601) and `event_type`.
- Tool call (`TELEM-008`): `agent_identity` (null if unknown), `tool`, `authorized`, `arguments_summary`, `session_id`.
- Credential issued (`TELEM-009`): `credential_name`, `audience`, `scope`, `ttl_seconds`, `issuer_auth`.
- Database sign-in (`TELEM-010`): `login_name`, `server`, `client_host`, `result`.
- Take identity from authentication, never from model output or request text.
- Never log secrets, tokens or argument values.
- Log refusals as well as successes.
- Add a test that runs one allowed and one refused call and checks both records.
