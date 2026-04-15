import { ActionResult } from './actions/base-action';

/**
 * Result of evaluating an `expect` block against an ActionResult.
 */
export interface ExpectValidationResult {
  success: boolean;
  errors: string[];
}

/**
 * Top-level shape of an `expect` block. All fields are optional; each
 * one is matched against the corresponding part of the action's
 * output (for RestApiCall-style actions) or against the output itself.
 *
 *   expect:
 *     status: 201
 *     headers: { ... }
 *     body:   { ... }
 *     output: { ... }   # match the raw ActionResult.output
 */
export interface ExpectBlock {
  status?: number;
  headers?: Record<string, any>;
  body?: any;
  output?: any;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO8601_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Check whether a string is one of the supported patterns
 * (e.g. "{{any}}", "{{uuid}}", "{{regex:^foo$}}").
 */
export function isPattern(value: unknown): value is string {
  return typeof value === 'string' && /^\{\{.+\}\}$/.test(value);
}

/**
 * Match `actual` against a pattern string. Returns an error message, or
 * null on success.
 */
export function matchPattern(actual: any, pattern: string, path: string): string | null {
  // pattern is "{{...}}"
  const inner = pattern.slice(2, -2).trim();

  if (inner === 'any') {
    return actual !== undefined && actual !== null
      ? null
      : `Expected ${path} to be non-null, got: ${actual}`;
  }
  if (inner === 'string') {
    return typeof actual === 'string'
      ? null
      : `Expected ${path} to be string, got: ${typeof actual}`;
  }
  if (inner === 'number') {
    return typeof actual === 'number'
      ? null
      : `Expected ${path} to be number, got: ${typeof actual}`;
  }
  if (inner === 'boolean') {
    return typeof actual === 'boolean'
      ? null
      : `Expected ${path} to be boolean, got: ${typeof actual}`;
  }
  if (inner === 'uuid') {
    return typeof actual === 'string' && UUID_RE.test(actual)
      ? null
      : `Expected ${path} to be UUID, got: ${JSON.stringify(actual)}`;
  }
  if (inner === 'iso8601') {
    return typeof actual === 'string' && ISO8601_RE.test(actual)
      ? null
      : `Expected ${path} to be ISO8601 timestamp, got: ${JSON.stringify(actual)}`;
  }
  if (inner.startsWith('regex:')) {
    const regexSrc = inner.slice('regex:'.length);
    let re: RegExp;
    try {
      re = new RegExp(regexSrc);
    } catch (e) {
      return `Invalid regex pattern at ${path}: ${regexSrc}`;
    }
    return typeof actual === 'string' && re.test(actual)
      ? null
      : `Expected ${path} to match /${regexSrc}/, got: ${JSON.stringify(actual)}`;
  }
  return `Unknown pattern at ${path}: ${pattern}`;
}

/**
 * Deep-compare `actual` against `expected`. Strings in `expected`
 * shaped like `{{...}}` are treated as patterns.
 */
export function matchValue(actual: any, expected: any, path: string): string[] {
  const errors: string[] = [];

  if (isPattern(expected)) {
    const err = matchPattern(actual, expected, path);
    if (err) errors.push(err);
    return errors;
  }

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) {
      errors.push(`Expected ${path} to be array, got: ${typeof actual}`);
      return errors;
    }
    if (actual.length !== expected.length) {
      errors.push(`Expected ${path} length ${expected.length}, got ${actual.length}`);
      return errors;
    }
    expected.forEach((item, idx) => {
      errors.push(...matchValue(actual[idx], item, `${path}[${idx}]`));
    });
    return errors;
  }

  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
      errors.push(`Expected ${path} to be object, got: ${JSON.stringify(actual)}`);
      return errors;
    }
    for (const [key, expectedValue] of Object.entries(expected)) {
      errors.push(...matchValue(actual[key], expectedValue, `${path}.${key}`));
    }
    return errors;
  }

  // primitive
  if (actual !== expected) {
    errors.push(
      `Expected ${path}: ${JSON.stringify(expected)}, got: ${JSON.stringify(actual)}`
    );
  }
  return errors;
}

/**
 * Apply an `expect` block to an ActionResult. The matcher understands a
 * few well-known response shapes so authors can write terse specs:
 *
 *   - expect.status    -> result.output.response.status (RestApiCall)
 *                         falls back to result.output.status
 *   - expect.headers   -> result.output.response.headers
 *                         falls back to result.output.headers
 *   - expect.body      -> result.output.response.body
 *                         falls back to result.output.body
 *   - expect.output    -> matched directly against result.output
 *
 * Anything else is treated as a structural match against result.output,
 * so `expect: { foo: 1 }` will match `result.output.foo === 1`.
 */
export function applyExpect(
  result: ActionResult,
  expectBlock: ExpectBlock | any
): ExpectValidationResult {
  const errors: string[] = [];
  if (!expectBlock || typeof expectBlock !== 'object') {
    return { success: true, errors: [] };
  }

  const output = result.output ?? {};
  const response = output?.response ?? output;

  const wellKnown = new Set(['status', 'headers', 'body', 'output']);
  const extraKeys = Object.keys(expectBlock).filter((k) => !wellKnown.has(k));

  if (expectBlock.status !== undefined) {
    const actualStatus = response?.status;
    errors.push(...matchValue(actualStatus, expectBlock.status, 'expect.status'));
  }

  if (expectBlock.headers !== undefined) {
    const actualHeaders = response?.headers ?? {};
    // case-insensitive header matching
    const lowerCased: Record<string, any> = {};
    if (actualHeaders && typeof actualHeaders === 'object') {
      for (const [k, v] of Object.entries(actualHeaders)) {
        lowerCased[k.toLowerCase()] = v;
      }
    }
    for (const [k, v] of Object.entries(expectBlock.headers)) {
      errors.push(...matchValue(lowerCased[k.toLowerCase()], v, `expect.headers.${k}`));
    }
  }

  if (expectBlock.body !== undefined) {
    const actualBody = response?.body;
    errors.push(...matchValue(actualBody, expectBlock.body, 'expect.body'));
  }

  if (expectBlock.output !== undefined) {
    errors.push(...matchValue(output, expectBlock.output, 'expect.output'));
  }

  if (extraKeys.length > 0) {
    const extras: Record<string, any> = {};
    for (const k of extraKeys) extras[k] = expectBlock[k];
    errors.push(...matchValue(output, extras, 'expect'));
  }

  return { success: errors.length === 0, errors };
}
