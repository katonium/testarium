/**
 * Context passed to actions at execution time.
 *
 * Actions should accept this as an optional second parameter so that
 * downstream frameworks (e.g. Playwright, custom harnesses) can inject
 * external resources such as auth contexts, DB clients, or fixtures
 * without the core engine being aware of them.
 *
 * This is intentionally loose (`Record<string, any>` shape) to keep the
 * core engine unopinionated.
 */
export interface ActionExecutionContext {
  testCaseId: string;
  testCaseName: string;
  /** Arbitrary extras injected by the host framework. */
  [key: string]: any;
}

export interface ActionResult {
  success: boolean;
  output: any;
}

export interface StepDefinition {
  name: string;
  id: string;
  kind: string;
  params?: any;
  if?: string;
  depends_on?: string[];
  /**
   * First-class assertion block applied to the ActionResult after the
   * action executes. See `core/src/expect.ts` for supported shapes and
   * pattern syntax.
   */
  expect?: any;
}

export abstract class BaseAction {
  /**
   * Execute the action.
   *
   * The `context` argument is optional to preserve backward compatibility
   * with actions authored before context plumbing existed. New actions
   * that need access to host-provided resources (auth contexts, DB
   * clients, etc.) should declare the parameter and read from it.
   */
  public abstract execute(
    step: StepDefinition,
    context?: ActionExecutionContext
  ): Promise<ActionResult>;
}
