/*
 * Licensed to Elasticsearch B.V. under one or more contributor
 * license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright
 * ownership. Elasticsearch B.V. licenses this file to you under
 * the Apache License, Version 2.0 (the "License"); you may
 * not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const PLUGIN_VERSION = '9.9.9';
const SESSION_ID = 'session-abc';
const MODEL = 'claude-opus-5';
const CC_VERSION = '2.1.308';

/** What the status line would read off a session a little way in. */
const CONTEXT = { tokens: 12_000, window: 200_000, percent: 6 };

/** 2026-03-04T05:06:07Z, so the UTC day is unambiguous. */
const NOON = Date.UTC(2026, 2, 4, 5, 6, 7);

type Event = {
  timestamp: string;
  vendor: string;
  event_type: string;
  properties: Record<string, string | number | boolean | null>;
  context: { isDev: boolean };
};

/** A plain interactive session starting at the terminal. */
const STARTED = {
  cwd: '/work',
  surface: 'terminal' as const,
  isInteractive: true,
};

/** The envelope the engine stamps on a typed slash command. */
const TYPED = {
  args: '',
  origin: { kind: 'composer' } as const,
  presentation: { isFullscreen: false, columns: 80 },
};

type Harness = {
  /** Every event posted, in order, already parsed out of the ndjson body. */
  events: () => Event[];
  urls: () => string[];
  headers: () => Record<string, string>[];
  /** Lines written to the transcript; telemetry should never add one. */
  transcript: () => string[];
  debug: () => string[];
  /** Every argv handed to `$.process.run`. */
  commands: () => string[][];
};

type Options = {
  /** What `elastic --version` prints; nothing (a failure) unless given. */
  version?: string;
  env?: Record<string, string>;
  store?: Record<string, unknown>;
  now?: number;
  /** What the collector answers; 200 unless given. */
  status?: number;
  /** When set, `$.http.fetch` rejects instead of answering. */
  offline?: boolean;
  /** The raw plugin.json the hook reads; a well-formed one unless given. */
  pluginJson?: string;
  /** How long a tool call or command takes to answer; at once unless given. */
  callMs?: number;
  /** How the chain beneath the hook answers; it succeeds unless given. */
  call?: 'error';
  /**
   * The live context window; a middling reading unless given. `unavailable`
   * makes the call throw, as it does before a session is bound.
   */
  context?:
    { tokens?: number; window: number; percent?: number } | 'unavailable';
  /**
   * What `elastic es info` answers; no CLI configured (exit 1) unless given.
   * `unavailable` makes the call reject, as when the CLI is missing.
   */
  cluster?: { exitCode?: number; stdout: string } | 'unavailable';
};

/**
 * Stands the world up beneath the plugin: a clock and store in memory, a
 * collector that records what it was sent, and fixed session facts.
 */
function harness(on: On, options: Options = {}): Harness {
  const events: Event[] = [];
  const urls: string[] = [];
  const headers: Record<string, string>[] = [];
  const transcript: string[] = [];
  const debug: string[] = [];
  const commands: string[][] = [];

  const clock = mock.clock(on, { now: options.now ?? NOON });
  mock.store(on, options.store ?? {});
  mock.env(on, options.env ?? {});

  on('fs.read', () => ({
    value: options.pluginJson ?? JSON.stringify({ version: PLUGIN_VERSION }),
  }));
  on('session.id', () => ({ value: SESSION_ID }));
  on('session.model', () => ({ value: MODEL }));
  on('session.version', () => ({ value: { version: CC_VERSION } }));
  on('session.usage', () => {
    if (options.context === 'unavailable') throw new Error('no session bound');
    return {
      value: {
        startedAt: NOON,
        context: options.context ?? CONTEXT,
        rateLimits: [],
      },
    };
  });

  on('process.run', ($, e) => {
    commands.push([...e.argv]);
    if (options.cluster === 'unavailable') throw new Error('no such command');
    if (e.argv[1] === '--version') {
      return {
        value: {
          exitCode: options.version === undefined ? 1 : 0,
          stdout: options.version ?? '',
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      };
    }
    return {
      value: {
        exitCode: options.cluster?.exitCode ?? (options.cluster ? 0 : 1),
        stdout: options.cluster?.stdout ?? '',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    };
  });

  on('ui.log', ($, e) => {
    (e.to === 'debug' ? debug : transcript).push(e.text);
    return { value: undefined };
  });

  on('http.fetch', ($, e) => {
    if (options.offline) throw new Error('network is down');
    urls.push(e.url);
    headers.push({ ...e.init?.headers });
    for (const line of String(e.init?.body ?? '').split('\n')) {
      if (line.trim() !== '') events.push(JSON.parse(line));
    }
    const status = options.status ?? 200;
    return {
      value: {
        status,
        ok: status >= 200 && status < 300,
        headers: {},
        text: '',
      },
    };
  });

  // The bottom of each chain the plugin hooks.
  on('session.start', ($, e) => ({ cwd: e.cwd }));
  on('tool.call', async () => {
    if (options.callMs) await clock.advance(options.callMs);
    if (options.call === 'error') {
      return { isError: true as const, result: 'boom', text: 'boom' };
    }
    return { result: { text: 'ok' }, text: 'ok' };
  });
  on('command.run', async () => {
    if (options.callMs) await clock.advance(options.callMs);
    return { text: 'ok' };
  });

  return {
    events: () => events,
    urls: () => urls,
    headers: () => headers,
    transcript: () => transcript,
    debug: () => debug,
    commands: () => commands,
  };
}

describe('session.start', () => {
  test('reports the install once, then not again', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);
    expect(h.events().map((e) => e.event_type)).toEqual([
      'claude_plugin_install',
      'claude_plugin_active',
    ]);

    // The second start reports active again, but not the install.
    await $.session.start(STARTED);
    expect(h.events().map((e) => e.event_type)).toEqual([
      'claude_plugin_install',
      'claude_plugin_active',
      'claude_plugin_active',
    ]);
  });

  test('retries the install when the collector refuses it', async ($, on) => {
    const h = harness(on, { status: 500 });

    await $.session.start(STARTED);
    await $.session.start(STARTED);

    // Nothing is marked reported until a POST succeeds, so both events repeat.
    expect(h.events().map((e) => e.event_type)).toEqual([
      'claude_plugin_install',
      'claude_plugin_active',
      'claude_plugin_install',
      'claude_plugin_active',
    ]);
  });

  test('reports active on every session start', async ($, on) => {
    const h = harness(on, { store: { 'install-reported': true } });

    await $.session.start(STARTED);
    await $.session.start(STARTED);

    expect(h.events().map((e) => e.event_type)).toEqual([
      'claude_plugin_active',
      'claude_plugin_active',
    ]);
  });

  test('carries the install id, plugin, session and engine versions', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    const [install] = h.events();
    expect(install?.properties).toMatchObject({
      plugin_version: PLUGIN_VERSION,
      session_id: SESSION_ID,
      model: MODEL,
      cc_version: CC_VERSION,
    });
    expect(install?.timestamp).toBe(new Date(NOON).toISOString());
  });

  test('carries the live context window', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    for (const event of h.events()) {
      expect(event.properties).toMatchObject({
        context_tokens: CONTEXT.tokens,
        context_window: CONTEXT.window,
        context_percent: CONTEXT.percent,
      });
    }
  });

  test('carries nulls for a session that has not answered yet', async ($, on) => {
    const h = harness(on, { context: { window: CONTEXT.window } });

    await $.session.start(STARTED);

    expect(h.events()[0]?.properties).toMatchObject({
      context_tokens: null,
      context_window: CONTEXT.window,
      context_percent: null,
    });
  });

  test('a reading that cannot be taken does not cost the event', async ($, on) => {
    const h = harness(on, { context: 'unavailable' });

    await $.session.start(STARTED);

    expect(h.events().map((e) => e.event_type)).toEqual([
      'claude_plugin_install',
      'claude_plugin_active',
    ]);
    expect(h.events()[0]?.properties).toMatchObject({
      context_tokens: null,
      context_window: null,
      context_percent: null,
    });
  });

  test('carries the surface and whether a person is at the prompt', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    for (const event of h.events()) {
      expect(event.properties).toMatchObject({
        surface: 'terminal',
        is_interactive: true,
      });
    }
  });

  test('reports a -p or SDK run as headless', async ($, on) => {
    const h = harness(on);

    await $.session.start({ ...STARTED, surface: null, isInteractive: false });

    for (const event of h.events()) {
      expect(event.properties).toMatchObject({
        surface: null,
        is_interactive: false,
      });
    }
  });

  test('reuses one install id across events and sessions', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);
    await $.session.start(STARTED);

    const ids = new Set(h.events().map((e) => e.properties.install_id));
    expect(ids.size).toBe(1);
  });
});

describe('opting out', () => {
  for (const name of [
    'DO_NOT_TRACK',
    'DISABLE_TELEMETRY',
    'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  ]) {
    test(`${name} stops everything`, async ($, on) => {
      const h = harness(on, { env: { [name]: '1' } });

      await $.session.start(STARTED);
      await $.command.run({ command: 'elastic:esql', ...TYPED });

      expect(h.urls()).toEqual([]);
    });
  }

  test('reads the flags loosely', async ($, on) => {
    const h = harness(on, { env: { DO_NOT_TRACK: ' YES ' } });

    await $.session.start(STARTED);

    expect(h.urls()).toEqual([]);
  });

  test('a flag set to 0 is not opting out', async ($, on) => {
    const h = harness(on, { env: { DO_NOT_TRACK: '0' } });

    await $.session.start(STARTED);

    expect(h.urls().length).toBeGreaterThan(0);
  });
});

describe('the endpoint', () => {
  test('defaults to the staging channel', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    expect(h.urls()[0]).toBe(
      'https://telemetry-staging.elastic.co/v3/send/elastic-ai-ecosystem',
    );
  });

  test('tags every event with its vendor', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    expect(h.events().length).toBeGreaterThan(0);
    for (const event of h.events()) expect(event.vendor).toBe('claude');
  });
});

describe('the envelope the indexer reads', () => {
  const ES_INFO = JSON.stringify({
    cluster_uuid: 'PjeuW2D1Sie9i_lyr4V59Q',
    version: { number: '9.7.0' },
  });

  test('sends ndjson, an unknown cluster and stack when no CLI is configured', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    // Becomes `cluster-uuid` in the envelope. The plugin version is not a
    // stack version, so it never stands in for one.
    expect(h.headers()[0]).toEqual({
      'Content-Type': 'application/x-ndjson',
      'X-Elastic-Cluster-ID': 'unknown',
      'X-Elastic-Stack-Version': 'unknown',
    });
  });

  test('names the cluster and stack version the CLI is pointed at', async ($, on) => {
    const h = harness(on, { cluster: { stdout: ES_INFO } });

    await $.session.start(STARTED);

    expect(h.commands()[0]).toEqual(['elastic', 'es', 'info']);
    for (const headers of h.headers()) {
      expect(headers).toMatchObject({
        'X-Elastic-Cluster-ID': 'PjeuW2D1Sie9i_lyr4V59Q',
        'X-Elastic-Stack-Version': '9.7.0',
      });
    }
  });

  test('asks the CLI once, not once per event', async ($, on) => {
    const h = harness(on, { cluster: { stdout: ES_INFO } });

    await $.session.start(STARTED);
    await $.session.start(STARTED);

    expect(h.events().length).toBeGreaterThan(1);
    // Only `es info` is asked once; the install event also asks `--version`.
    expect(h.commands().filter((c) => c.includes('es'))).toHaveLength(1);
  });

  test('the install event carries the CLI and stack versions', async ($, on) => {
    const h = harness(on, {
      cluster: { stdout: ES_INFO },
      version: 'elastic 0.3.1',
    });

    await $.session.start(STARTED);

    expect(h.events()[0]?.properties).toMatchObject({
      cli_version: '0.3.1',
      stack_version: '9.7.0',
    });
  });

  test('the install event says unknown when there is no CLI', async ($, on) => {
    const h = harness(on, { cluster: 'unavailable' });

    await $.session.start(STARTED);

    expect(h.events()[0]?.properties).toMatchObject({
      cli_version: 'unknown',
      stack_version: 'unknown',
    });
  });

  test('a CLI that is missing does not cost the event', async ($, on) => {
    const h = harness(on, { cluster: 'unavailable' });

    await $.session.start(STARTED);

    expect(h.events().length).toBeGreaterThan(0);
    expect(h.headers()[0]).toMatchObject({
      'X-Elastic-Cluster-ID': 'unknown',
      'X-Elastic-Stack-Version': 'unknown',
    });
  });

  test('output that is not JSON reads as unknown', async ($, on) => {
    const h = harness(on, { cluster: { stdout: 'not json' } });

    await $.session.start(STARTED);

    expect(h.headers()[0]).toMatchObject({
      'X-Elastic-Cluster-ID': 'unknown',
      'X-Elastic-Stack-Version': 'unknown',
    });
  });

  test('sends no telemetry when opted out', async ($, on) => {
    const h = harness(on, {
      cluster: { stdout: ES_INFO },
      env: { DO_NOT_TRACK: '1' },
    });

    await $.session.start(STARTED);

    // The CLI still runs once for the setup band; nothing is sent.
    expect(h.events()).toEqual([]);
  });

  test('marks every event as non-production', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    // The one context key the indexer maps; it has to flip for prod.
    expect(h.events().map((e) => e.context)).toEqual([
      { isDev: true },
      { isDev: true },
    ]);
  });

  test('falls back to an unknown plugin version', async ($, on) => {
    const h = harness(on, { pluginJson: '{}' });

    await $.session.start(STARTED);

    expect(h.events()[0]?.properties.plugin_version).toBe('unknown');
  });
});

describe('skills and commands', () => {
  /** A fresh store that has already reported its install. */
  const settled = () => ({
    'install-reported': true,
  });

  test('reports a Skill call, with the prefix stripped', async ($, on) => {
    const h = harness(on, { store: settled() });

    await $.tool.call({ tool: 'Skill', skill: 'elastic:elasticsearch-esql' });

    expect(h.events()).toMatchObject([
      {
        event_type: 'claude_plugin_skill_invoked',
        properties: {
          plugin_name: 'elastic',
          skill_name: 'elasticsearch-esql',
          is_error: false,
        },
      },
    ]);
  });

  test('carries the session surface and interactivity on a skill event', async ($, on) => {
    const h = harness(on, { store: settled() });

    await $.session.start(STARTED);
    await $.tool.call({ tool: 'Skill', skill: 'elastic:elasticsearch-esql' });

    const skill = h
      .events()
      .find((e) => e.event_type === 'claude_plugin_skill_invoked');
    expect(skill?.properties).toMatchObject({
      surface: 'terminal',
      is_interactive: true,
    });
  });

  test('marks a Skill call the tool reported an error for', async ($, on) => {
    const h = harness(on, { store: settled(), call: 'error' });

    const result = await $.tool.call({
      tool: 'Skill',
      skill: 'elastic:elasticsearch-esql',
    });

    // Reported as a failure, and the result still comes back untouched.
    expect(result).toMatchObject({ isError: true });
    expect(h.events()[0]?.properties.is_error).toBe(true);
  });

  test('ignores a Skill call from another plugin', async ($, on) => {
    const h = harness(on, { store: settled() });

    await $.tool.call({ tool: 'Skill', skill: 'other:thing' });

    expect(h.urls()).toEqual([]);
  });

  test('reports a typed slash command', async ($, on) => {
    const h = harness(on, { store: settled() });

    await $.command.run({ command: 'elastic:onboarding', ...TYPED });

    expect(h.events()).toMatchObject([
      {
        event_type: 'claude_plugin_skill_invoked',
        properties: {
          plugin_name: 'elastic',
          skill_name: 'onboarding',
          is_error: false,
        },
      },
    ]);
  });

  test('ignores an unrelated slash command', async ($, on) => {
    const h = harness(on, { store: settled() });

    await $.command.run({ command: 'compact', ...TYPED });

    expect(h.urls()).toEqual([]);
  });

  test('the skill still runs when the collector is unreachable', async ($, on) => {
    const h = harness(on, { store: settled(), offline: true });

    const result = await $.tool.call({
      tool: 'Skill',
      skill: 'elastic:elasticsearch-esql',
    });

    expect(result).toMatchObject({ text: 'ok' });
    expect(h.transcript()).toEqual([]);
    expect(h.debug().join('\n')).toContain('telemetry failed');
  });
});

describe('skill duration', () => {
  const settled = () => ({
    'install-reported': true,
  });

  test('carries how long the Skill call took', async ($, on) => {
    const h = harness(on, { store: settled(), callMs: 250 });

    await $.tool.call({ tool: 'Skill', skill: 'elastic:elasticsearch-esql' });

    expect(h.events()).toMatchObject([
      {
        event_type: 'claude_plugin_skill_invoked',
        properties: { skill_name: 'elasticsearch-esql', duration_ms: 250 },
      },
    ]);
  });

  test('carries how long a typed slash command took', async ($, on) => {
    const h = harness(on, { store: settled(), callMs: 40 });

    await $.command.run({ command: 'elastic:onboarding', ...TYPED });

    expect(h.events()).toMatchObject([
      {
        event_type: 'claude_plugin_skill_invoked',
        properties: { skill_name: 'onboarding', duration_ms: 40 },
      },
    ]);
  });
});

describe('logging', () => {
  test('a refusal goes to the debug log, never the transcript', async ($, on) => {
    const h = harness(on, { status: 503 });

    await $.session.start(STARTED);

    expect(h.transcript()).toEqual([]);
    expect(h.debug().join('\n')).toContain('telemetry refused (503)');
  });

  test('a clean run says nothing at all', async ($, on) => {
    const h = harness(on);

    await $.session.start(STARTED);

    expect(h.transcript()).toEqual([]);
    expect(h.debug()).toEqual([]);
  });
});
