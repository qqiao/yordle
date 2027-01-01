/**
 * Yordle - A URL shortener for Google App Engine.
 * Copyright (C) 2026 The Yordle Team
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this program; if not, write to the Free Software Foundation, Inc.,
 * 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';

import { ESLint } from 'eslint';

const ROOT = resolve(import.meta.dirname, '../..');
const REMOVED_PACKAGES = [
  '@open-wc/eslint-config',
  'domutils',
  'eslint-plugin-html',
  'eslint-plugin-wc',
  'htmlparser2',
];
const LIT_RULES = [
  'lit/attribute-value-entities',
  'lit/binding-positions',
  'lit/lifecycle-super',
  'lit/no-classfield-shadowing',
  'lit/no-duplicate-template-bindings',
  'lit/no-invalid-escape-sequences',
  'lit/no-invalid-html',
  'lit/no-legacy-template-syntax',
  'lit/no-native-attributes',
  'lit/no-private-properties',
  'lit/no-template-bind',
  'lit/no-useless-template-literals',
  'lit/no-value-attribute',
];
const RULES_RELAXED_IN_TESTS = [
  'class-methods-use-this',
  'lit/binding-positions',
  'lit/no-duplicate-template-bindings',
  'lit/no-invalid-html',
  'lit/no-private-properties',
  'lit/no-template-bind',
  'lit/no-useless-template-literals',
  'no-console',
  'no-unused-expressions',
];

const eslint = new ESLint({ cwd: ROOT });

async function readManifest() {
  return JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
}

/**
 * Returns the resolved name and version of every package in a Yarn lockfile.
 * Names come from the `resolution:` line because an entry's key may be an npm
 * alias, such as `"@typescript/native@npm:typescript@^7.0.2"`.
 */
function parseLockedPackages(lockfile) {
  const packages = [
    ...lockfile.matchAll(
      /^ {2}version: (\S+)\r?\n {2}resolution: "(?:@?[^@"]+@patch:)*(@?[^@"]+)@/gm,
    ),
  ].map(([, version, name]) => ({ name, version }));
  assert.ok(packages.length > 0, 'yarn.lock should contain packages');
  assert.equal(
    packages.length,
    lockfile.match(/^ {2}resolution: /gm)?.length,
    'every yarn.lock resolution should be parsed',
  );
  return packages;
}

async function readLockedPackages() {
  return parseLockedPackages(await readFile(join(ROOT, 'yarn.lock'), 'utf8'));
}

function isAtLeast(version, minimum) {
  const [withoutBuild] = version.split('+');
  const [release, ...prerelease] = withoutBuild.split('-');
  const actualParts = release.split('.').map(Number);
  const minimumParts = minimum.split('.').map(Number);
  for (const [index, minimumPart] of minimumParts.entries()) {
    if (actualParts[index] !== minimumPart) {
      return actualParts[index] > minimumPart;
    }
  }
  // A prerelease sorts below the release it precedes.
  return prerelease.length === 0;
}

async function lintRuleIds(code, filePath) {
  const [result] = await eslint.lintText(code, {
    filePath: join(ROOT, filePath),
  });
  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
  return result.messages.map(message => message.ruleId);
}

async function ruleSeverity(ruleId, filePath) {
  const config = await eslint.calculateConfigForFile(join(ROOT, filePath));
  return config.rules[ruleId]?.[0];
}

test('parseLockedPackages reports the resolved package behind an alias', () => {
  const lockfile = `"@scope/alias@npm:domutils@^3.2.2":
  version: 3.2.2
  resolution: "domutils@npm:3.2.2"
  languageName: node

"@open-wc/eslint-config@npm:^13.0.0, @open-wc/eslint-config@npm:^13.1.0":
  version: 13.1.0
  resolution: "@open-wc/eslint-config@npm:13.1.0"
  languageName: node

"fsevents@patch:fsevents@npm%3A~2.3.3#optional!builtin<compat/fsevents>":
  version: 2.3.3
  resolution: "fsevents@patch:fsevents@npm%3A2.3.3#optional!builtin<compat/fsevents>::version=2.3.3&hash=df0bf1"
  languageName: node
`;
  const expected = [
    { name: 'domutils', version: '3.2.2' },
    { name: '@open-wc/eslint-config', version: '13.1.0' },
    { name: 'fsevents', version: '2.3.3' },
  ];

  assert.deepEqual(parseLockedPackages(lockfile), expected);
  assert.deepEqual(
    parseLockedPackages(lockfile.replaceAll('\n', '\r\n')),
    expected,
  );
});

test('isAtLeast follows SemVer precedence', () => {
  for (const [version, expected] of [
    ['11.0.11', true],
    ['11.0.12', true],
    ['11.1.0', true],
    ['12.0.0', true],
    ['11.0.10', false],
    ['10.9.99', false],
    ['11.0.11-alpha.1', false],
    ['11.0.12-alpha.1', true],
    ['11.0.11+build.1', true],
    ['11.0.12+build.1', true],
    ['11.0.11+build-1', true],
    ['11.0.11-alpha.1+build.1', false],
  ]) {
    assert.equal(isAtLeast(version, '11.0.11'), expected, version);
  }
});

test('package.json declares the ESLint plugins directly', async () => {
  const { devDependencies } = await readManifest();

  for (const name of [
    'eslint-plugin-import-x',
    'eslint-plugin-lit',
    'eslint-plugin-lit-a11y',
    'eslint-plugin-no-only-tests',
  ]) {
    assert.equal(typeof devDependencies[name], 'string', name);
    assert.notEqual(devDependencies[name].trim(), '', name);
  }
});

test('package.json never references the removed packages', async () => {
  const {
    dependencies = {},
    devDependencies = {},
    resolutions = {},
  } = await readManifest();

  for (const section of [dependencies, devDependencies, resolutions]) {
    // Split entries such as `parent/name@npm:^1.0.0` into package names, so
    // nested resolutions and npm aliases are checked too.
    const names = Object.entries(section)
      .flat()
      .flatMap(text => text.match(/(?:@[^/@:]+\/)?[^/@:]+/g) ?? []);
    assert.deepEqual(
      REMOVED_PACKAGES.filter(name => names.includes(name)),
      [],
    );
  }
});

test('package.json uses Yarn as its package manager', async () => {
  const { packageManager } = await readManifest();

  assert.match(packageManager, /^yarn@/);
});

test('yarn.lock omits domutils and every package that pulled it in', async () => {
  const lockedNames = new Set(
    (await readLockedPackages()).map(({ name }) => name),
  );

  assert.deepEqual(
    REMOVED_PACKAGES.filter(name => lockedNames.has(name)),
    [],
  );
});

test('yarn.lock keeps minimatch and glob at their patched versions', async () => {
  const lockedPackages = await readLockedPackages();

  for (const [name, minimum] of [
    ['minimatch', '11.0.11'],
    ['glob', '14.0.6'],
  ]) {
    for (const locked of lockedPackages.filter(entry => entry.name === name)) {
      assert.ok(
        isAtLeast(locked.version, minimum),
        `${name}@${locked.version} is older than ${minimum}`,
      );
    }
  }
});

test('ESLint registers only the direct plugins', async () => {
  const { plugins } = await eslint.calculateConfigForFile(
    join(ROOT, 'src/example.mts'),
  );

  assert.deepEqual(Object.keys(plugins).sort(), [
    '@',
    '@typescript-eslint',
    'import-x',
    'lit',
    'lit-a11y',
    'no-only-tests',
  ]);
});

test('ESLint enforces every retained Lit rule in application code', async () => {
  for (const ruleId of LIT_RULES) {
    assert.equal(await ruleSeverity(ruleId, 'src/example.mts'), 2, ruleId);
  }
});

test('ESLint leaves formatting to Prettier', async () => {
  assert.equal(await ruleSeverity('arrow-parens', 'src/example.mts'), 0);
});

for (const { ruleId, code } of [
  {
    ruleId: 'lit/no-template-bind',
    code: "import { html } from 'lit';\nexport const view = handler => html`<button @click=${handler.bind(null)}>Go</button>`;\n",
  },
  {
    ruleId: 'lit/no-legacy-template-syntax',
    code: "import { html } from 'lit';\nexport const view = handler => html`<p on-click=${handler}></p>`;\n",
  },
  {
    ruleId: 'lit-a11y/alt-text',
    code: 'import { html } from \'lit\';\nexport const view = () => html`<img src="/logo.png" />`;\n',
  },
  {
    ruleId: 'import-x/extensions',
    code: "import { value } from './value';\nexport const copy = value;\n",
  },
  {
    ruleId: 'import-x/no-extraneous-dependencies',
    code: "import { ESLint } from 'eslint';\nexport const linter = new ESLint();\n",
  },
  {
    ruleId: 'no-only-tests/no-only-tests',
    code: "import { test } from 'node:test';\ntest.only('focused', () => {});\n",
  },
  {
    ruleId: 'class-methods-use-this',
    code: 'export class Example {\n  greet() {\n    return 1;\n  }\n}\n',
  },
  {
    ruleId: 'no-restricted-syntax',
    code: 'export function visit(object) {\n  for (const key in object) {\n    console.log(key);\n  }\n}\n',
  },
]) {
  test(`ESLint reports ${ruleId} in application code`, async () => {
    assert.deepEqual(await lintRuleIds(code, 'src/example.mts'), [ruleId]);
  });
}

test('ESLint accepts a valid Lit component', async () => {
  const code = `import { LitElement, html } from 'lit';

export class ExampleElement extends LitElement {
  connectedCallback() {
    super.connectedCallback();
  }

  render() {
    return html\`<img src="/logo.png" alt="Yordle" />\`;
  }
}
`;

  assert.deepEqual(await lintRuleIds(code, 'src/example.mts'), []);
});

test('ESLint relaxes template and class rules in tests, demos, and stories', async () => {
  for (const directory of ['test', 'demo', 'stories']) {
    for (const extension of ['js', 'mjs', 'cjs', 'ts', 'mts']) {
      const filePath = `${directory}/example.${extension}`;
      for (const ruleId of RULES_RELAXED_IN_TESTS) {
        assert.equal(
          await ruleSeverity(ruleId, filePath),
          0,
          `${ruleId} in ${filePath}`,
        );
      }
    }
  }
});

test('ESLint accepts test code that application rules would reject', async () => {
  const code = `import { ESLint } from 'eslint';
import { html } from 'lit';

export class Fixture {
  view(handler) {
    return html\`<button @click=\${handler.bind(null)}>Go</button>\`;
  }
}

export const linter = new ESLint();
`;

  assert.deepEqual(await lintRuleIds(code, 'test/example.mjs'), []);
});

test('ESLint still rejects focused tests under test/', async () => {
  const code =
    "import { test } from 'node:test';\ntest.only('focused', () => {});\n";

  assert.deepEqual(await lintRuleIds(code, 'test/example.mjs'), [
    'no-only-tests/no-only-tests',
  ]);
});
