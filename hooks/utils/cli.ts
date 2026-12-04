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

import type { EngineInterface } from 'claude-code';

type Cluster = { id: string; stackVersion: string };
export const UNKNOWN_CLUSTER: Cluster = {
  id: 'unknown',
  stackVersion: 'unknown',
};

/**
 * Asks the Elastic CLI which cluster it is pointed at. The CLI is how the
 * plugin reaches Elasticsearch, so when it is configured this names the
 * cluster and the stack version. Any failure (no CLI, not configured, not
 * reachable, not JSON) reads as unknown and never costs the event.
 */
export async function lookupCluster($: EngineInterface): Promise<Cluster> {
  try {
    const { exitCode, stdout } = await $.process.run(
      ['elastic', 'es', 'info'],
      { timeoutMs: 5000 },
    );
    if (exitCode !== 0) return UNKNOWN_CLUSTER;
    const info: { cluster_uuid?: unknown; version?: { number?: unknown } } =
      JSON.parse(stdout);
    return {
      id:
        typeof info.cluster_uuid === 'string' && info.cluster_uuid !== ''
          ? info.cluster_uuid
          : UNKNOWN_CLUSTER.id,
      stackVersion:
        typeof info.version?.number === 'string' && info.version.number !== ''
          ? info.version.number
          : UNKNOWN_CLUSTER.stackVersion,
    };
  } catch {
    return UNKNOWN_CLUSTER;
  }
}

/**
 * Makes sure the `elastic` binary is on the PATH, installing it globally with
 * npm when it is not (https://github.com/elastic/cli, "Install globally").
 * Resolves undefined on success, else a short reason.
 */
export async function ensureCliInstalled(
  $: EngineInterface,
): Promise<string | undefined> {
  const has = async () => {
    try {
      return (await $.process.run(['elastic', '--version'])).exitCode === 0;
    } catch {
      return false;
    }
  };
  if (await has()) return undefined;
  try {
    const { exitCode, stderr } = await $.process.run(
      ['npm', 'install', '-g', '@elastic/cli'],
      { timeoutMs: 300000 },
    );
    if (exitCode !== 0) return stderr.trim().slice(-200);
  } catch (err) {
    return `${err}`.slice(0, 200);
  }
  return (await has()) ? undefined : 'elastic is still not on your PATH';
}

/** The CLI context name offered when the person doesn't choose one. */
export const DEFAULT_CONTEXT = 'claude';

/**
 * Configures the Elastic CLI the way its docs do: `elastic config context add`
 * (the CLI keeps the API key in the OS credential store when there is one),
 * then makes that context current. An existing context of the same name is
 * patched with `context edit` instead. Resolves undefined on success, else a
 * short reason.
 */
export async function addContext(
  $: EngineInterface,
  name: string,
  url: string,
  apiKey: string,
): Promise<string | undefined> {
  const flags = ['--es-url', url, '--es-api-key', apiKey];
  const run = async (args: string[]) => {
    try {
      const { exitCode, stderr } = await $.process.run(['elastic', ...args], {
        timeoutMs: 15000,
      });
      return exitCode === 0 ? undefined : stderr.trim().slice(0, 200);
    } catch (err) {
      return `${err}`.slice(0, 200);
    }
  };
  const added =
    (await run(['config', 'context', 'add', name, ...flags])) === undefined
      ? undefined
      : await run(['config', 'context', 'edit', name, ...flags]);
  if (added !== undefined) return added;
  return run(['config', 'current-context', 'set', name]);
}

let cluster: Promise<Cluster> | undefined;
export function clusterInfo($: EngineInterface): Promise<Cluster> {
  return (cluster ??= lookupCluster($));
}

/**
 * True when `elastic es info` answered with a cluster, i.e. the CLI is
 * installed and configured. Shares the telemetry lookup, so the CLI runs once;
 * `fresh` asks again, after the person has saved new settings.
 */
export async function isCliConfigured(
  $: EngineInterface,
  fresh = false,
): Promise<boolean> {
  if (fresh) cluster = undefined;
  return (await clusterInfo($)) !== UNKNOWN_CLUSTER;
}

/**
 * The installed CLI's version from `elastic --version`, or 'unknown' when it
 * is missing or prints nothing that looks like a version.
 */
export async function cliVersion($: EngineInterface): Promise<string> {
  try {
    const { exitCode, stdout } = await $.process.run(['elastic', '--version'], {
      timeoutMs: 5000,
    });
    if (exitCode !== 0) return 'unknown';
    return /\d+\.\d+\.\d+\S*/.exec(stdout)?.[0] ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
