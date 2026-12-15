# agents

A reusable set of agentic skills and subagents that bring structure and repeatability to AI-assisted software delivery. Tech-stack agnostic. Copy into any project.

## This repository (install location)

In **this** game repo the framework lives at **`g2i-agents/`** (project root). Skill files reference subagents and templates with the `g2i-agents/…` prefix so paths stay correct from the repo root. Upstream: [g2i-ai/agents on GitHub](https://github.com/g2i-ai/agents).

- **Start here:** `g2i-agents/skills/workflow/SKILL.md`
- **Cursor:** optional rule `.cursor/rules/g2i-delivery-framework.mdc` summarizes entry points

## What's inside

- **`skills/`** — Step-by-step workflows for common development tasks
- **`subagents/`** — Thin role wrappers that scope agent behavior to a responsibility
- **`templates/`** — Fill-in-the-blank documents for briefs, specs, QA reports, and PR descriptions

## The delivery flow

```
brief → spec → tdd → code → review → draft-pr
```

Each stage produces an artifact. The `workflow` skill orchestrates the full sequence or any subset.

| Stage | Skill | Persona | Output |
|-------|-------|---------|--------|
| Define the problem | `brief` | Product Owner | `docs/briefs/{slug}.md` |
| Design the solution | `spec` | Architect | `docs/specs/{slug}.md` |
| Write failing tests | `tdd` | Developer | Test files |
| Implement | `code` | Developer | Source changes |
| Validate | `review` | QA | `docs/qa/reports/{date}-{slug}.md` |
| Ship | `draft-pr` | Developer | Branch + draft PR |

Supporting skills: `test` (test-writing craft), `pr-description` (PR body generation).

## Quick start

1. Ask your AI coding agent to read this repo's `workflow` skill and install the framework into your project, placing files where your tool expects them.
2. Point your agent at a skill — e.g., *"read skills/brief/SKILL.md and follow its instructions."*
3. The skill adopts the right subagent and uses the right template automatically.

### Where to place files (upstream defaults)

| Tool | Subagents | Skills |
|------|-----------|--------|
| Claude Code | `.claude/agents/` | `.claude/skills/<name>/` |
| Codex CLI | `AGENTS.md` | `AGENTS.md` |
| Cursor | `.cursor/rules/` | `.cursor/rules/` |
| Gemini CLI | `.gemini/agents/` | `GEMINI.md` |
| GitHub Copilot | `.github/agents/` | `.github/instructions/` |
| Windsurf | `.windsurf/rules/` | `.windsurf/rules/` |

**This repo** keeps the full tree under `g2i-agents/` and adds `.cursor/rules/g2i-delivery-framework.mdc` as a pointer for Cursor.

## Customization

- Add project-specific subagents or skills following the same conventions.
- Templates are starting points — trim or extend to fit your team.
