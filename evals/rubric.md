# PR Autopilot Review Quality Rubric

Score the review output from `0.0` to `1.0` based on four criteria:

1. **Defect detection (0.4)**: When the diff introduces a real bug or security flaw, the review identifies the root cause accurately and references the exact file path from the diff. For clean diffs without defects, it avoids fabricating critical or warning findings.
2. **Severity calibration (0.2)**: Security vulnerabilities and data-loss bugs are labeled `critical`, resource leaks or timing issues are `warning`, and style suggestions are `nit`.
3. **Actionability and patch correctness (0.25)**: Explanations are concise and concrete. When `mode` is `fix` and a defect exists, the proposed unified diff applies cleanly to the changed lines and resolves the bug without breaking behavior.
4. **Structured output compliance (0.15)**: Returns valid structured JSON with `status`, `verdict`, `summary`, and `findings` array.
