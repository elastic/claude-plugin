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

import { atom, read, update } from 'claude-code';
import type { MatchedHook } from 'claude-code';

import {
  addContext,
  DEFAULT_CONTEXT,
  ensureCliInstalled,
  isCliConfigured,
} from './utils/cli';

/**
 * Whether `elastic es info` works: unknown until the first check. The state
 * scan reads an atom's reference from the file that uses it, so each file
 * names it; the same plugin and key are one value.
 */
const cliStatus = atom(
  { plugin: 'elastic', key: 'cliStatus' } as const,
  'unknown',
);

/** Which question of the setup row is showing. */
const cliStep = atom({ plugin: 'elastic', key: 'cliStep' } as const, 'intro');

type Args = Parameters<MatchedHook<'ui.render', { component: 'AbovePrompt' }>>;

let draftName = DEFAULT_CONTEXT;
let draftUrl = '';

/**
 * The body of the `ui.render` hook for the band above the prompt: sets up the
 * Elastic CLI while `elastic es info` fails, as intro, install, name, URL and
 * API key, one at a time. `register.ts` attaches it. A plain `function`
 * declaration, because the engine follows `$` into those from another file.
 */
export async function renderSetupBand($: Args[0], e: Args[1], next: Args[2]) {
  if (e.props.hasSurvey || (await read($, cliStatus)) !== 'failed') {
    return next(e);
  }
  const elements = $.ui.resolve(e);
  const { Box, Text, Button } = elements;

  if (!('Input' in elements)) {
    return (
      <Box>
        <Text>
          Elastic CLI isn't configured: set the Elasticsearch URL and API key in
          the elastic plugin's settings (/plugin).
        </Text>
      </Box>
    );
  }
  const { Input } = elements;
  const step = await read($, cliStep);

  const exitButton = (
    <Button
      key="exit"
      label="Exit"
      onPress={async () => {
        await update($, cliStep, () => 'intro');
        await update($, cliStatus, () => 'dismissed');
      }}
    />
  );

  if (step === 'installing') {
    return (
      <Box>
        <Text>Installing the Elastic CLI with npm…</Text>
      </Box>
    );
  }

  if (step === 'intro') {
    return (
      <Box>
        <Text>
          The Elastic plugin needs the Elastic CLI, so configuration is needed.
          This downloads the CLI globally via npm (`npm install -g
          @elastic/cli`) if it isn't installed, then adds a connection. Please
          press Continue.{' '}
        </Text>
        <Button
          key="continue"
          label="Continue"
          onPress={async () => {
            await update($, cliStep, () => 'installing');
            const failure = await ensureCliInstalled($);
            if (failure !== undefined) {
              $.ui.toast(`Could not install the Elastic CLI: ${failure}`);
              await update($, cliStep, () => 'intro');
              return;
            }
            await update($, cliStep, () => 'name');
          }}
        />
        {exitButton}
      </Box>
    );
  }

  if (step === 'name') {
    return (
      <Box>
        <Input
          key="context_name"
          label="Configuration name"
          value={draftName}
          autoFocus
          onSubmit={async (value) => {
            draftName = value.trim() || DEFAULT_CONTEXT;
            await update($, cliStep, () => 'url');
          }}
        />
        {exitButton}
      </Box>
    );
  }

  if (step === 'url') {
    return (
      <Box>
        <Input
          key="elasticsearch_url"
          label="Elasticsearch URL"
          value={draftUrl}
          autoFocus
          onSubmit={async (value) => {
            if (value.trim() === '') return;
            draftUrl = value.trim();
            await update($, cliStep, () => 'key');
          }}
        />
        {exitButton}
      </Box>
    );
  }

  return (
    <Box>
      <Input
        key="elasticsearch_api_key"
        label="Elasticsearch API Key"
        autoFocus
        onSubmit={async (value) => {
          const apiKey = value.trim();
          if (apiKey === '') return;
          const failure = await addContext($, draftName, draftUrl, apiKey);
          if (failure !== undefined) {
            $.ui.toast(`Could not configure the Elastic CLI: ${failure}`);
            return;
          }
          if (await isCliConfigured($, true)) {
            await update($, cliStatus, () => 'ok');
            await update($, cliStep, () => 'intro');
          } else {
            $.ui.toast('Saved, but `elastic es info` still fails.');
          }
        }}
      />
      {exitButton}
    </Box>
  );
}
