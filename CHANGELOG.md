# Changelog

All notable changes to this plugin are documented here.

## [Unreleased]

### Added

- chore: sync agent-skills 0.9.2 (#119)
- chore: sync agent-skills 0.9.1 (#113)

## [0.2.2] - 2026-12-16

### Added

- docs: declare the plugin's mod in plain words (#109)

## [0.2.1] - 2026-12-16

### Added

- [Claude Plugin] Fix hooks module line the plugin directory could not follow (#106)

## [0.2.0] - 2026-12-16

### Added

- chore: sync agent-skills 0.9.0 (#102)
  - Skills removed: `security/generate-security-sample-data`
- [Telemetry] Add cli version to telemetry events (#94)
- Update `plugin.json` with logo (#93)
- chore: sync agent-skills 0.8.0 (#76)
  - Skills added: `security/threat-hunting`
- [Claude Plugin] update README with new telemetry section for opt-out instructions (#67)
- Added anonymous product usage data collection to help us find issues and improve the plugin. Opt out with `DO_NOT_TRACK=1`, `DISABLE_TELEMETRY=1`, or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` (#58)
- chore: sync agent-skills 0.7.0 (#61)
  - Skills added: `kibana/kibana-cases`, `kibana/kibana-context-engine`, `observability/csp-investigation`, `security/alert-analysis`, `security/ml-integrations`

## [0.1.0] - 2026-09-29

### Added

- Add Elastic Docs MCP server (`https://www.elastic.co/docs/_mcp/`) so Claude can search and retrieve Elastic documentation without leaving the conversation (#25)

## [0.0.1] - 2026-09-10

### Added

- Add TypeScript testing, linting, and formatting infrastructure (#3)
- chore: sync agent-skills 0.6.0 (#2)
  - Skills added: `cloud/onboarding`, `cloud/provisioning`, `elasticsearch/elasticsearch-anomaly-detection`, `elasticsearch/elasticsearch-anomaly-detection-explainer`, `elasticsearch/elasticsearch-cluster-health`, `elasticsearch/elasticsearch-esql`, `elasticsearch/elasticsearch-index-design`, `elasticsearch/elasticsearch-ingest`, `elasticsearch/elasticsearch-onboarding`, `elasticsearch/elasticsearch-query-optimization`, `elasticsearch/elasticsearch-reindex`, `elasticsearch/elasticsearch-search-relevance`, `kibana/kibana-agent-builder`, `kibana/kibana-alerting-rules`, `kibana/kibana-anomaly-detection`, `kibana/kibana-dashboards`, `kibana/kibana-workflows`, `observability/k8s-investigation`, `observability/llm-obs`, `observability/onboarding`, `observability/service-reliability`, `observability/sre-triage`, `security/alert-triage`, `security/case-management`, `security/detection-rule-management`, `security/generate-security-sample-data`
