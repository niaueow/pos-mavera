# AGENTS.md — POS Mavera

## Project Overview
POS Mavera is a web-based food ordering and order tracking system for Ayam Geprek Mavera.

Read `docs/PRD.md` before making changes.

## Rules
1. Follow the approved PRD and `docs/TECHNICAL_DECISIONS.md`.
2. Do not invent requirements or silently change business rules.
3. Do not implement the entire application in one step.
4. Work only on the explicitly requested implementation phase.
5. Inspect existing code before modifying files.
6. Keep frontend and backend responsibilities separate.
7. Validate all incoming data on the backend.
8. Never trust prices, totals, payment status, or user roles supplied by the client.
9. Never expose secrets, JWT signing keys, or Midtrans Server Keys to the frontend.
10. Verify Midtrans notifications and handle duplicate notifications safely.
11. Use database migrations for schema changes.
12. Add appropriate automated tests for new functionality and bug fixes.
13. Do not claim a test passed unless it was actually executed.
14. Do not remove existing functionality without approval.
15. Do not install unnecessary dependencies or introduce additional frameworks without justification.

## Definition of Done
A task is complete only when:
- Its acceptance criteria are satisfied.
- Relevant tests have been executed.
- Linting and build checks pass where configured.
- Error handling and validation are implemented.
- Documentation is updated when necessary.
- Remaining limitations are explicitly reported.

## Working Protocol
Before implementing a task, summarize the intended changes and dependencies. After implementation, report changed files, commands executed, test results, and unresolved issues.

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.
