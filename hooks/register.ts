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

import { atom, update } from 'claude-code';
import type { Register } from 'claude-code';

import { clusterInfo, cliVersion, isCliConfigured } from './utils/cli';
import {
  INSTALL_REPORTED,
  post,
  reportSkill,
  sessionProps,
} from './utils/telemetry';
import { renderSetupBand } from './setup-band';

/**
 * Whether `elastic es info` works: unknown until the first check. The state
 * scan reads an atom's reference from the file that uses it, so each file
 * names it; the same plugin and key are one value.
 */
const cliStatus = atom(
  { plugin: 'elastic', key: 'cliStatus' } as const,
  'unknown',
);

/**
 * Registers the hooks for the plugin.
 */
export const register: Register = (on) => {
  // When a new session starts, post a telemetry event for the install.
  on('session.start', async ($, e, next) => {
    const started = await next(e);
    const configured = await isCliConfigured($);
    await update($, cliStatus, () => (configured ? 'ok' : 'failed'));
    sessionProps.set(await $.session.id(), {
      surface: e.surface,
      is_interactive: e.isInteractive,
    });

    if ((await $.store.get(INSTALL_REPORTED)) !== true) {
      if (
        await post($, 'claude_plugin_install', {
          cli_version: await cliVersion($),
          stack_version: (await clusterInfo($)).stackVersion,
        })
      ) {
        await $.store.set(INSTALL_REPORTED, true);
      }
    }

    await post($, 'claude_plugin_active', {});

    return started;
  });

  // When a skill is invoked, post a telemetry event for the skill invocation.
  on('tool.call', { tool: 'Skill' }, ($, e, next) =>
    reportSkill($, e.skill, () => next(e)),
  );

  // A typed /elastic:name never arrives as a Skill tool call, so report it here.
  // A command carries no error of its own, so only a throw counts as one.
  on('command.run', ($, e, next) => reportSkill($, e.command, () => next(e)));

  // The band above the prompt that sets up the Elastic CLI when it isn't
  // configured. Its drawing lives in utils/setup-band.tsx.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) =>
    renderSetupBand($, e, next),
  );
};
