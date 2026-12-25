# PayCore Design System (`DESIGN.md`)

**Direction:** Institutional Clearinghouse / Ledger-Room (`taste-skill` `ledger-room` + `worktop` + `audit`)
**Filter:** `antislop` (no decorative glows, no glassmorphism, no em dashes, no nested boxes)

## Palette
- **Canvas (`--bg-canvas`):** `#0b0d10` (deep obsidian ink)
- **Ledger Surface (`--bg-surface`):** `#111419` (primary work surface)
- **Recessed Well (`--bg-well`):** `#080a0c` (inputs, JSON inspector, table headers)
- **Structural Hairline (`--border`):** `#222730`
- **Primary Ink (`--text-primary`):** `#f3f4f6`
- **Secondary Ink (`--text-muted`):** `#9ca3af` (WCAG AA > 6.5:1 on `#0b0d10` and `#111419`)
- **Settlement Accent:** Emerald `#10b981` (primary transfer action, balanced/published states)
- **Contention / Pending Accent:** Amber `#f59e0b` (`409` / `429` / `PENDING`)
- **Debit / Error Accent:** Rose `#f43f5e` (`DEBIT`, `422` / `500` / `FAILED`)

## Typography
- **UI & Headings:** `Figtree` (self-hosted via `@fontsource/figtree`), heading weight `600`, tracking `-0.02em`
- **Ledger Figures & IDs:** `JetBrains Mono` (self-hosted via `@fontsource/jetbrains-mono`), `font-variant-numeric: tabular-nums`

## Layout Rules
- **Trace sums to rows:** Account balances appear in an aligned ledger table with `Total System Balance` in the `tfoot` directly below the `Balance` column.
- **Worktop:** Transfer & Idempotency controls sit beside their live HTTP response inspector; Concurrency Storm controls sit beside their status breakdown and before/after balance conservation proof.
- **Audit:** Ledger transactions and Outbox events use aligned tables with inline status filtering and zero nested card stacks.
