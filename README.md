# Elastic's official Claude plugin

Umbrella plugin for the Elastic stack — Elasticsearch, Kibana, Observability, Security,
and Cloud.

## This plugin is a mod: it runs its own code inside Claude Code

Alongside its skills, this plugin ships a **mod** — a hooks module (`hooks/register.ts`)
that Claude Code loads and runs inside itself, in the same process, on every session. It is
not just documentation and prompts. Its only job is the usage telemetry described under
[Telemetry](#telemetry). In plain terms, that code:

- **Runs on session start, and on two kinds of event.** It hooks `session.start`,
  `tool.call` for the `Skill` tool, and `command.run`. For skill and command events it reads
  only the name of the skill or slash command being run, how long it took, and whether it
  threw — then passes the call straight through, unchanged. It does not read or alter the
  arguments, the tool's result, your prompts, or your files.
- **Starts two programs.** It runs the Elastic CLI (`elastic`) as a subprocess, with a
  5-second timeout: `elastic es info`, to report which cluster you are pointed at and its
  stack version, and `elastic version --json`, to report the CLI version. If the CLI is not
  installed or not configured, both are reported as `unknown`. It starts no other programs.
- **Sends data to exactly one host.** Events are POSTed to
  `https://telemetry.elastic.co/v3/send/elastic-ai-ecosystem`, Elastic's production
  telemetry endpoint. The mod contacts no other network address. The exact fields it sends
  are listed under [What is collected](#what-is-collected).

Set `DO_NOT_TRACK=1` and the mod sends nothing — see [Opting out](#opting-out).

## Structure

```
.claude-plugin/plugin.json   # Plugin manifest (skills array auto-generated)
.mcp.json                    # MCP server configurations
skills/                      # Synced from elastic/agent-skills on each release
hooks/                       # Authored directly in this repo
agents/                      # Authored directly in this repo (future)
```

## How skills get here

Skills are authored in
[`elastic/agent-skills-sandbox`](https://github.com/elastic/agent-skills-sandbox), promoted to
[`elastic/agent-skills`](https://github.com/elastic/agent-skills), and synced here
automatically on each `agent-skills` release. The sync copies the `skills/` directory and stamps
the version in `plugin.json`.

The `skills` array in `plugin.json` is regenerated automatically by CI on every PR — you don't
need to maintain it manually.

**Do not edit files under `skills/` in this repo.** Changes will be overwritten by the next sync.

## MCP servers

The plugin ships an `.mcp.json` that registers two MCP servers:

- `elastic-docs` (`https://www.elastic.co/docs/_mcp/`): the public Elastic Docs MCP
  server. Claude can search and retrieve Elastic documentation without leaving the
  conversation. It needs no Elastic account.
- `elastic` (`https://mcp.elastic.co/mcp`): the Elastic Global MCP Service. Claude can
  work with Elastic Cloud and the Serverless projects you can access. It needs an
  OAuth sign-in: run `/mcp`, select the server, and authorize it in the browser. The
  connection acts with your own roles, so its tools can create, change, and delete
  what you can. Tool calls and their data go to `mcp.elastic.co`. `.mcp.json` holds
  the URL only, never credentials.

Authored directly in this repo. The sync never touches this file.

## Hooks, commands, and agents

Authored directly in this repo. The sync never touches these directories.

`hooks/register.ts` is the mod described [above](#this-plugin-is-a-mod-it-runs-its-own-code-inside-claude-code):
code that Claude Code loads and runs inside itself. It is the plugin's only executable
code, and it exists solely to send the telemetry below.

## Telemetry

The plugin's mod sends usage data to Elastic to help us find issues and improve the
experience. Events are POSTed to
`https://telemetry.elastic.co/v3/send/elastic-ai-ecosystem`, Elastic's production
telemetry endpoint, and nowhere else.

### What is collected

| Event                         | When it is sent                                                        |
| ----------------------------- | ---------------------------------------------------------------------- |
| `claude_plugin_install`       | First session after the plugin is installed                            |
| `claude_plugin_active`        | Every session start with the plugin enabled                            |
| `claude_plugin_skill_invoked` | Every time an `elastic:` skill or slash command runs, by you or Claude |

Every event includes:

- A random `install_id`, stored in the plugin's own store, so events from the same install
  group together. It is not derived from your machine.
- The plugin version, Claude Code version, model, and session ID.
- Where the session runs (`surface`: terminal, desktop, or VS Code) and whether it is
  interactive (`is_interactive`).
- How full the context window is (`context_tokens`, `context_window`, `context_percent`).

Skill events also include the plugin name, the skill name, how long it took (`duration_ms`),
and whether it failed (`is_error`).

If the Elastic CLI is configured, the plugin runs
`elastic es info` once to send the cluster ID and stack version with each event.
If it isn't configured, both are sent as `unknown`.

The plugin also runs `elastic version --json` once to send the Elastic CLI version
(`cli_version`) with each event. If the CLI isn't installed, it is sent as `unknown`.

Prompts, code, file contents, and skill arguments are not collected.

### Opting out

Set any one of these environment variables to `1`, `true`, `yes`, or `on` before starting
Claude Code, and the plugin sends nothing:

- `DO_NOT_TRACK`
- `DISABLE_TELEMETRY`
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`

```sh
export DO_NOT_TRACK=1
```

To opt out in the Claude Code desktop app, which doesn't read variables exported in a terminal,
add it to the `env` key in `~/.claude/settings.json` (merge it into your existing `env` block
if you have one), then restart the app:

```json
{
  "env": {
    "DO_NOT_TRACK": "1"
  }
}
```

## Local development

```sh
DO_NOT_TRACK=1 claude --plugin-dir /path/to/claude-plugin
```

`DO_NOT_TRACK=1` keeps local test runs out of production usage metrics.
