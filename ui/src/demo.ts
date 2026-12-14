import { GitPullRequest, ListChecks, FileDiff } from "lucide-react"

export const guide = {
  repo: "b3-pr-autopilot",
  title: "PR Autopilot",
  summary: "Review a pull request and see exactly what the agent found.",
  action: "Open PR Autopilot",
  steps: [
    { icon: GitPullRequest, title: "Start with a change", text: "Watch the sample review or paste a public GitHub pull request." },
    { icon: ListChecks, title: "Follow the agent", text: "Choose Review for findings or Fix for a proposed patch. Open a step to see the evidence." },
    { icon: FileDiff, title: "Check the result", text: "Compare the changed lines and check which tests actually ran." },
  ],
}
