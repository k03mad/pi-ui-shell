import assert from 'node:assert/strict';
import {test} from 'node:test';

import {createBashToolDefinition, type ExtensionAPI} from '@earendil-works/pi-coding-agent';
import {Text} from '@earendil-works/pi-tui';

import shell from '../app/index.ts';

test('adds a description only to the shared shell schema and removes only its own field', t => {
  const on = t.mock.fn();
  const tools: object[] = [];

  shell({
    on,
    registerToolRenderer: t.mock.fn(),
    getAllTools: () => tools,
  } as unknown as ExtensionAPI);

  const ctx = {cwd: process.cwd()};
  const schema = createBashToolDefinition(ctx.cwd).parameters;
  const original = schema.properties;

  t.after(() => {
    schema.properties = original;
  });

  const start = on.mock.calls.find(c => c.arguments[0] === 'session_start')?.arguments[1];
  const stop = on.mock.calls.find(c => c.arguments[0] === 'session_shutdown')?.arguments[1];
  tools.push({name: 'other', parameters: schema}, {name: 'bash', parameters: {}});
  start({}, ctx);
  assert.equal(schema.properties, original);
  tools.push({name: 'powershell', parameters: schema});
  start({}, ctx);
  const props = schema.properties;
  assert.equal(Object.keys(props)[0], 'description');
  start({}, ctx);
  assert.equal(schema.properties, props);
  stop();
  assert.ok(!Object.hasOwn(props, 'description'));
  start({}, ctx);
  const foreign = {type: 'string'};
  Object.assign(schema.properties, {description: foreign});
  stop();
  assert.equal(Reflect.get(schema.properties, 'description'), foreign);
});

test('wraps sanitized labels, passes the underlying command component through updates and delegates non-shell renderers', t => {
  const registerToolRenderer = t.mock.fn();
  shell({on: t.mock.fn(), registerToolRenderer} as unknown as ExtensionAPI);
  const resolve = registerToolRenderer.mock.calls[0]?.arguments[0];
  const command = new Text('command', 0, 0);
  const renderCall = t.mock.fn((..._args: unknown[]) => command);
  const base = {renderCall};

  assert.equal(
    resolve('other', () => base),
    base,
  );

  assert.equal(resolve('bash', t.mock.fn()), undefined);

  for (const name of ['bash', 'powershell']) {
    const view = resolve(name, () => base);
    const theme = {style: (s: string): string => s};
    assert.equal(view.renderCall({}, theme, {}), command);
    const labeled = view.renderCall({description: '\u001B[31mhello world'}, theme, {});
    labeled.invalidate();

    assert.deepEqual(
      labeled.render(7).map((s: string) => s.trimEnd()),
      ['# hello', '  world', '', 'command'],
    );

    const label = labeled.children[0];
    assert.deepEqual(label.render(1), []);
    assert.ok(label.render(3).length > 1);
    view.renderCall({description: ' '}, theme, {lastComponent: labeled});

    assert.equal(
      Reflect.get(renderCall.mock.calls.at(-1)?.arguments[2] as object, 'lastComponent'),
      command,
    );
  }
});
