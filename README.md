# AI Self-Healing Playwright E2E Framework

A production-style **SDET portfolio project** built with **TypeScript, Playwright, and Vitest** that demonstrates how to make E2E automation resilient to UI refactors **without hiding real functional bugs**.

## Why This Matters for SDET Roles

Traditional E2E suites break on minor frontend changes (`#cart-link` -> `[data-testid="view-bag-button"]`). At the same time, naive "AI healing" can accidentally mask genuine regressions. This framework solves both problems using four engineering guardrails:

1. **Constrained Candidate Selection** — Instead of letting an LLM hallucinate arbitrary CSS selectors, `domExtractor.ts` extracts compact, visible interactive DOM candidates and asks the AI provider to pick an existing candidate index.
2. **Confidence Threshold Gating** — Suggestions below `HEALING_CONFIDENCE_THRESHOLD` (default `0.70`) are rejected so unrelated elements are never clicked by mistake.
3. **Persistent Cache + PR Patch Generation** — Healed selectors are cached in `.healing-cache/healed-locators.json` to avoid repeated AI calls, and every run outputs `reports/healing-patches.md` with ready-to-apply selector diffs.
4. **AI Failure Triage (Drift vs. Real Bugs)** — `AITriageReporter` collects console/network `5xx` errors and classifies failures (`NETWORK_5XX`, `ASSERTION_FAILURE`, `LOCATOR_DRIFT`, `TIMEOUT_OR_FLAKY`) into `reports/ai-triage-report.md`.

## Architecture

```mermaid
flowchart LR
    T["Playwright Test (Page Object)"] --> S["SmartPage.resolveLocator()"]
    S -->|"Primary selector visible"| OK["Execute Action"]
    S -->|"Timeout"| C{"Healing Cache Hit?"}
    C -->|"Yes & visible"| OK
    C -->|"No"| D["Extract Visible DOM Candidates"]
    D --> AI["AI Provider (Gemini / OpenAI / Heuristic Mock)"]
    AI -->|"Confidence >= 0.70 & visible"| P["Save Cache + Log Patch Event"]
    P --> OK
    AI -->|"Rejected / Not found"| F["Fail Test -> AITriageReporter"]
    F --> R["reports/ai-triage-report.md"]
```

## Quick Start

```bash
npm install
npx playwright install chromium
npm test
```

What `npm test` runs:
- `npm run typecheck` — strict TypeScript check
- `npm run test:unit` — Vitest unit tests for semantic matching, confidence/visibility guards, cache persistence, and failure classification
- `npm run test:e2e` — Playwright tests against the built-in **NovaTech Store** demo app (`demo-app/server.ts`) covering:
  1. `v1` UI baseline (0 healings)
  2. `v2` refactored UI (every primary selector renamed -> automatically self-healed & logged to `reports/healing-patches.md`)
  3. `bug=true` mode (HTTP 500 checkout bug caught cleanly and classified as `NETWORK_5XX`)

## Switching AI Providers

By default, `AI_PROVIDER=mock` uses `HeuristicMockProvider` (semantic tokenization, synonym matching, and tag compatibility) so the entire framework runs **offline with zero API keys**.

To use a live cloud LLM:

```bash
# Google Gemini
AI_PROVIDER=gemini GEMINI_API_KEY=your_key_here npm run test:e2e

# OpenAI
AI_PROVIDER=openai OPENAI_API_KEY=your_key_here npm run test:e2e
```

## Project Structure

```text
├── demo-app/
│   └── server.ts                  # Local demo store with v1, refactored v2, and bug=true modes
├── src/
│   ├── ai/provider.ts             # Pluggable AIProvider (Gemini, OpenAI, HeuristicMock)
│   ├── healing/
│   │   ├── domExtractor.ts        # Compact visible DOM candidate extractor
│   │   ├── healingCache.ts        # Persistent JSON healing cache & JSONL event log
│   │   └── selfHealingLocator.ts  # SmartPage & SmartLocator wrapper
│   ├── triage/
│   │   ├── failureAnalyzer.ts     # Failure classifier & Markdown patch/triage renderers
│   │   └── aiTriageReporter.ts    # Custom Playwright Reporter
│   └── types.ts                   # Shared TypeScript contracts
├── tests/
│   ├── unit/selfHealing.test.ts   # Unit tests (Vitest)
│   └── e2e/
│       ├── fixtures.ts            # SmartPage + network 5xx capture fixture
│       ├── pages/ShopPage.ts      # Page Object Model targeting v1 selectors
│       └── checkout.spec.ts       # v1 baseline, v2 self-healing, and bug triage E2E specs
└── .github/workflows/ci.yml       # GitHub Actions CI pipeline
```

## Interview Talking Points

- **How do you prevent an AI self-healer from clicking the wrong button?** Constrained candidate extraction + action-tag compatibility checks + confidence threshold gating (`>= 0.70`) + visibility verification.
- **How do you keep AI costs and latency low in CI?** Persistent healing cache (`.healing-cache/healed-locators.json`) + patch diff generation (`reports/healing-patches.md`) so engineers update Page Objects permanently via PR.
- **How do you separate flaky UI locator drift from real defects?** Network `5xx` interception, assertion tracking, and post-failure AI triage classification (`NETWORK_5XX` vs `ASSERTION_FAILURE` vs `LOCATOR_DRIFT`).
