# PRD: [Feature or project name]

> **How this works.** You fill in the parts marked YOU and approve the PRD. The agent does the rest: it builds, writes the tests, runs QA_CHECKLIST.md and opens a pull request. You don't watch the build. You review the PR and the open decisions.

**Status:** Draft / Approved / Building / In review / Done
**Repo:** LiveWireDepot/[repo]
**Owner:** Mark
**Builder:** [Claude Code / Codex] · **Reviewer:** [the other one]
**Budget:** [max agent runs, or max $ spend, before it has to stop and ask]

---

## 1. Why (YOU, 2–3 sentences)
What problem this solves and who it's for. If it isn't clear why, it isn't ready to build.

## 2. What "done" looks like (YOU, plain English)
Acceptance criteria: one line each, testable, written from the user's point of view. The agent turns every line into a test or a QA check. A line that can't be checked gets rewritten.

- [ ] AC-1:
- [ ] AC-2:
- [ ] AC-3:

## 3. Design calls already made (YOU)
Settle the decisions you'd otherwise make live while watching. Keep it short.

| Question | Decision |
|---|---|
| | |

## 4. Out of scope (YOU)
What the agent must not touch or add. This is how scope creep stops without you watching.

-

## 5. Constraints (YOU or agent)
Stack, hosting, cost, keys, browsers and devices, anything that can't change.

-

---

## 6. Plan (AGENT fills in, YOU approve before the build starts)
- Approach:
- Files likely to change:
- Tests to add (each mapped to an AC):
- Risks:

## 7. Decision queue (AGENT writes, YOU answer in batches)
When the agent hits a question the PRD doesn't answer, it doesn't stop and wait. It picks the most reasonable default, notes it here and keeps going. You confirm or override in the next batch.

| # | Question | Default the agent took | Your call |
|---|---|---|---|
| D-1 | | | |

## 8. Done report (AGENT fills in, attached to the PR)
- Each AC: pass / fail, with the test or screenshot that proves it
- QA_CHECKLIST.md results
- Screenshots: phone (390px) and desktop (1440px)
- Deploy preview link
- Anything left undone, and why

---

### Rules for the agent
1. Read this PRD and the repo's AGENTS.md before writing code.
2. Never widen scope past section 4. New ideas go in the decision queue as "possible follow-up".
3. "Done" means every AC passes and QA_CHECKLIST.md is clean, not "it looks finished".
4. A separate reviewer pass (different model or vendor) runs before the PR is marked ready.
5. Stop and ask only for things you can't undo: deleting data, spending past budget, changing secrets or keys, pushing to main.
