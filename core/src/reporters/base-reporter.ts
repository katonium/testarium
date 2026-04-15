export interface TestResult {
  testCaseId: string;
  testCaseName: string;
  steps: StepResult[];
  success: boolean;
  startTime: Date;
  endTime: Date;
  duration: number;
}

export interface StepResult {
  stepId: string;
  stepName: string;
  kind: string;
  success: boolean;
  output: any;
  startTime: Date;
  endTime: Date;
  duration: number;
}

export abstract class BaseReporter {
  public abstract reportTestStart(testCaseId: string, testCaseName: string): Promise<void>;
  public abstract reportStepStart(stepId: string, stepName: string, kind: string): Promise<void>;
  public abstract reportStepEnd(stepId: string, success: boolean, output: any): Promise<void>;
  public abstract reportStepSkipped(stepId: string, stepName: string, kind: string, reason: string): Promise<void>;
  public abstract reportTestEnd(testCaseId: string, success: boolean): Promise<void>;
  public abstract generateReport(): Promise<void>;

  /**
   * Wrap step execution so host frameworks can produce nested UI
   * (e.g. Playwright's `test.step()`, Jest's `describe`, Allure's
   * sub-steps). The default implementation is a pass-through and
   * simply invokes `fn`.
   *
   * Reporters that override this MUST ensure `fn` is called exactly
   * once and its return value (or thrown error) is propagated.
   */
  public async wrapStep<T>(
    _stepId: string,
    _name: string,
    fn: () => Promise<T>
  ): Promise<T> {
    return fn();
  }
}
