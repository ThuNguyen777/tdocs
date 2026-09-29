// Turns the build-time Scalar configuration text back into an object in the browser. Kept free of Docusaurus imports
// so node:test can load it.
//
// @scalar/docusaurus serializes the configuration with serializeConfigToJs: plain JSON.stringify output, unless a
// top-level option is a function (e.g. `onBeforeRequest`), whose source is then appended — no longer JSON.
// JSON is read with JSON.parse, so the API page works under a Content-Security-Policy without 'unsafe-eval'. Only a
// configuration that really carries functions is evaluated. The text is produced at build time from the site's own
// config file, never from anything a visitor sends.

type Configuration = Record<string, unknown>;

/** Names a function option could read in the code this replaced: `new Function('Scalar', 'element', …)`. */
export type Scope = {Scalar?: unknown; element?: unknown};

const PREFIX = 'scalar-api-reference:';

const isObject = (value: unknown): value is Configuration => typeof value === 'object' && value !== null && !Array.isArray(value);

const kindOf = (value: unknown) => (value === null ? 'null' : Array.isArray(value) ? 'an array' : `a ${typeof value}`);

function requireObject(value: unknown): Configuration {
  if (!isObject(value)) throw new TypeError(`${PREFIX} the Scalar configuration must be an object, got ${kindOf(value)}`);
  return value;
}

/** Reads the configuration as JSON first; evaluates it only when it is not JSON (function options). */
export function parseConfiguration(source: unknown, scope: Scope = {}): Configuration {
  if (typeof source !== 'string' || !source.trim()) {
    throw new TypeError(`${PREFIX} the Scalar configuration is empty or missing`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    return requireObject(evaluate(source, scope));
  }
  return requireObject(json);
}

function evaluate(source: string, {Scalar, element}: Scope): unknown {
  let make: (scalar: unknown, element: unknown) => unknown;
  try {
    // Newlines around the source: a trailing `// comment` cannot swallow the closing parenthesis.
    make = new Function('Scalar', 'element', `return (\n${source}\n);`) as typeof make;
  } catch (error) {
    if (error instanceof EvalError) {
      throw new Error(
        `${PREFIX} the Scalar configuration contains functions, which need 'unsafe-eval' in the Content-Security-Policy; ` +
          'remove the function options or allow unsafe-eval on the API page',
        {cause: error},
      );
    }
    if (error instanceof SyntaxError) {
      throw new SyntaxError(`${PREFIX} the Scalar configuration is neither JSON nor a JavaScript object: ${error.message}`, {cause: error});
    }
    throw error;
  }
  // Errors thrown while the configuration runs are its own and reach the caller unchanged.
  return make(Scalar, element);
}
