# QA Review Report

**Date:** {YYYY-MM-DD}  
**Branch:** {Branch name}  
**Commit:** {Commit hash}  
**Reviewer:** {Current Git User}

## Summary

**Decision:** {PASS / PASS WITH RECOMMENDATIONS / BLOCK}

{Brief 2-3 sentence summary of review findings and decision}

## Changes Reviewed

{Number} files changed, {X} insertions(+), {Y} deletions(-)

### Files Modified:

- `{file path}` - {Brief description}
- `{file path}` - {Brief description}

### Files Added:

- `{file path}` - {Brief description}

### Files Deleted:

- `{file path}` - {Reason}

## Automated Checks

{For each verification check run, record:}

### {Check Name}

- **Status:** {PASS/FAIL/SKIPPED}
- **Result:** {Result description}
- **Command:** {Command used}
- **Errors:** {If failed, list errors}

## Quality Gate Checklist

### Code Quality

- {Check item 1}
- {Check item 2}
- {Check item 3}

### Testing

- {Check item 1}
- {Check item 2}
- {Check item 3}

### Documentation

- {Check item 1}
- {Check item 2}
- {Check item 3}

### Security

- {Check item 1}
- {Check item 2}
- {If not applicable, mark as skipped}

### Performance

- {Check item 1}
- {Check item 2}
- {If not applicable, mark as skipped}

### Accessibility

- {Check item 1}
- {Check item 2}
- {If not applicable, mark as skipped}

## Issues Found

### P0 - Critical Priority

**Issue {N}: {Title}**

- **Description:** {Detailed description}
- **Location:** {File path and line numbers}
- **Impact:** {Impact description}
- **Fix:** {Recommended fix}
- **File:** `{file path}`

### P1 - High Priority

{Repeat structure for each P1 issue}

### P2 - Medium Priority

{Repeat structure for each P2 issue}

### P3 - Low Priority

{Repeat structure for each P3 issue}

## Decision Rationale

**{PASS/PASS WITH RECOMMENDATIONS/BLOCK}** - {Detailed explanation of decision}

{Explain why this decision was made, referencing specific findings}

## Required Actions

{If blocked or has recommendations, list required actions}

1. {Action 1}
2. {Action 2}

{If passed, state: "None - PR is ready to merge."}
