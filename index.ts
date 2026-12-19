import {createBashToolDefinition, type ExtensionAPI} from '@earendil-works/pi-coding-agent';
import {
  type Component,
  Container,
  replaceControlCharacters,
  Spacer,
  stripTerminalSequences,
  Text,
  truncateToWidth,
} from '@earendil-works/pi-tui';

const isShell = (name: string): boolean => name === 'bash' || name === 'powershell';

const field = {
  type: 'string',
  description: "Brief purpose in the user's language. Omit if obvious.",
};

class LabeledCall extends Container {}

export default (pi: ExtensionAPI): void => {
  let edited: {description?: unknown} | undefined;

  pi.on('session_start', (_, ctx) => {
    // Pi shares the shell schema between its builtins and wrappers that reuse the definition
    const schema = createBashToolDefinition(ctx.cwd).parameters;

    if (!pi.getAllTools().some(tool => isShell(tool.name) && tool.parameters === schema)) {
      return;
    }

    if (
      Object.isFrozen(schema) ||
      !Object.isExtensible(schema.properties) ||
      'description' in schema.properties
    ) {
      return;
    }

    // providers that follow schema order can stream the label before the command
    const properties = {description: field, ...schema.properties};
    schema.properties = properties;
    edited = properties;
  });

  pi.on('session_shutdown', () => {
    if (edited?.description === field) {
      delete edited.description;
    }

    edited = undefined;
  });

  pi.registerToolRenderer((name, getRenderer) => {
    const base = getRenderer();
    const call = base?.renderCall;

    if (!isShell(name) || !call) {
      return base;
    }

    return {
      ...base,
      renderCall(args, theme, ctx): Component {
        const last = ctx.lastComponent;
        const lastComponent = last instanceof LabeledCall ? last.children.at(-1) : last;
        const command = call(args, theme, {...ctx, lastComponent});
        const description = (args as {description?: unknown} | undefined)?.description;

        const label =
          typeof description === 'string'
            ? replaceControlCharacters(stripTerminalSequences(description)).trim()
            : '';

        if (!label) {
          return command;
        }

        const result = new LabeledCall();
        const title = `# ${label}`;
        const style = (text: string): string => theme.style(text, {fg: 'muted', italic: true});

        if (ctx.expanded) {
          result.addChild(new Text(style(title), 0, 0));
        } else {
          result.addChild({
            invalidate() {
              // no cached state
            },
            render(width) {
              // strip the ellipsis resets so the tool background stays intact
              const line = truncateToWidth(title, width, '…');
              return [style(stripTerminalSequences(line))];
            },
          });
        }

        result.addChild(new Spacer(1));
        result.addChild(command);
        return result;
      },
    };
  });
};
