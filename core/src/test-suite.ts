import { TestCase } from './test-engine';
import { StepDefinition } from './actions/base-action';

/**
 * A TestSuite lets a single YAML file declare multiple related test
 * cases that share a common `defaults` block. Each `case` is expanded
 * into a standalone TestCase by deep-merging the defaults with the
 * case's fields.
 *
 * Two case shapes are supported:
 *
 *   # Flat form: shorthand for a single step
 *   - name: "401 no token"
 *     kind: RestApiCall         # optional; defaults to defaults.kind
 *     params: { ... }
 *     expect: { status: 401 }
 *
 *   # Multi-step form
 *   - name: "happy path"
 *     steps:
 *       - kind: RestApiCall
 *         params: { ... }
 *       - kind: PostgreSQL
 *         params: { ... }
 */
export interface TestSuiteDefinition {
  kind: string; // e.g. "TestSuite/v1"
  name: string;
  defaults?: Partial<StepDefinition> & { kind?: string; [k: string]: any };
  cases: TestSuiteCase[];
}

export interface TestSuiteCase {
  name: string;
  id?: string;
  kind?: string;
  params?: any;
  expect?: any;
  if?: string;
  depends_on?: string[];
  steps?: Array<Partial<StepDefinition> & { [k: string]: any }>;
  [k: string]: any;
}

/**
 * True when the given parsed YAML object is a TestSuite.
 */
export function isTestSuite(parsed: any): parsed is TestSuiteDefinition {
  if (!parsed || typeof parsed !== 'object') return false;
  const kind = typeof parsed.kind === 'string' ? parsed.kind : '';
  return kind.startsWith('TestSuite/') && Array.isArray(parsed.cases);
}

/**
 * Deep-merge two plain-object values. Arrays are replaced (not
 * concatenated) so a case can fully override a defaults array. Scalars
 * and arrays from `override` take precedence.
 */
function deepMerge<T = any>(base: any, override: any): T {
  if (override === undefined) return base;
  if (base === undefined) return override;
  if (
    base === null ||
    override === null ||
    Array.isArray(base) ||
    Array.isArray(override) ||
    typeof base !== 'object' ||
    typeof override !== 'object'
  ) {
    return override;
  }
  const out: Record<string, any> = { ...base };
  for (const [k, v] of Object.entries(override)) {
    out[k] = deepMerge(base[k], v);
  }
  return out as T;
}

/**
 * Expand a TestSuite into a list of TestCases. Each case becomes its
 * own TestCase; flat-form cases are wrapped into a single-step TestCase.
 */
export function expandTestSuite(suite: TestSuiteDefinition): TestCase[] {
  const defaults = suite.defaults ?? {};
  const out: TestCase[] = [];

  suite.cases.forEach((c, caseIdx) => {
    const caseName = c.name ?? `case-${caseIdx + 1}`;

    let steps: StepDefinition[];
    if (Array.isArray(c.steps) && c.steps.length > 0) {
      // Multi-step: merge defaults into each step.
      steps = c.steps.map((s, stepIdx) => {
        const merged = deepMerge<StepDefinition>(defaults, s);
        if (!merged.id) merged.id = s.id ?? `#${stepIdx + 1}`;
        if (!merged.name) merged.name = s.name ?? `${caseName} step ${stepIdx + 1}`;
        if (!merged.kind) {
          throw new Error(
            `Suite case '${caseName}' step ${stepIdx + 1} is missing 'kind'`
          );
        }
        return merged as StepDefinition;
      });
    } else {
      // Flat form: the case itself is a single step.
      const { steps: _omit, ...flat } = c;
      const merged = deepMerge<Record<string, any>>(defaults, flat);
      if (!merged.kind) {
        throw new Error(`Suite case '${caseName}' is missing 'kind'`);
      }
      if (!merged.id) merged.id = c.id ?? '#1';
      if (!merged.name) merged.name = caseName;
      steps = [merged as StepDefinition];
    }

    out.push({
      kind: 'TestCase/v1',
      version: '1',
      name: `${suite.name} :: ${caseName}`,
      step: steps,
    });
  });

  return out;
}

/**
 * Convenience: load either a TestCase or a TestSuite from a parsed YAML
 * object and return a list of TestCases. Single TestCases come back as
 * a 1-element array so callers can treat both shapes uniformly.
 */
export function toTestCases(parsed: any): TestCase[] {
  if (isTestSuite(parsed)) {
    return expandTestSuite(parsed);
  }
  // Assume TestCase-shaped.
  const testCase = parsed as TestCase;
  if (testCase.step && Array.isArray(testCase.step)) {
    testCase.step.forEach((step: any, idx: number) => {
      if (!step.id) step.id = `#${idx + 1}`;
    });
  }
  return [testCase];
}
