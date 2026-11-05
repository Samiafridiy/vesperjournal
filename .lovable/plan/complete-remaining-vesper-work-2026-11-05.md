# Complete Remaining Vesper Work

## Goals
- Complete the approved trade-tag management specification while preserving existing trade records and scoring behavior.
- Finish safe, previously approved fixes and verify the unfinished Market Intel, Labor, screenshot-review, voice, and trade-save paths.
- Leave publishing and account-specific MetaTrader setup untouched.

## Implementation
1. Add per-user tag configuration for default label edits, visibility, custom tags, stable internal identities, and mistake-counting preference. Keep existing trade columns and saved values unchanged; resolve historical labels through aliases and retain readable labels for deleted tags.
2. Add a Manage tags control on New Trade, use visible configured tags in the form, and map voice-extracted default tags to the current labels. Preserve the existing trade input and save flow.
3. Update label-dependent analytics/scoring lookups to resolve stable keys without changing existing formulas; include custom tags in frequency analysis, and only apply the explicitly selected mistake-count setting to generic mistake handling.
4. Finish remaining safe items: recency-first Live News ordering with importance badges and fallback visibility, and consistent breakeven-excluded Analytics win-rate denominators.
5. Exercise Labor, trade screenshots/review, voice input, and saving through the preview where available; check build/runtime output and tests, record external blockers, then commit the changes.

## Technical details
- Store user-owned tag settings in one RLS-protected public table with explicit authenticated grants and owner-scoped policies.
- Use stable built-in keys plus custom UUID keys. Keep canonical labels and historical aliases in settings; do not rewrite existing trades.
- Default labels remain code-defined when no per-user setting exists, so first use does not require seeding rows.
- Do not publish or perform external MetaTrader setup. Real microphone, paid AI, or unavailable data-provider behavior will be reported if the preview cannot exercise it.