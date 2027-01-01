# ProcureFlow design system

ProcureFlow is the working identity of the Smart Procurement & Purchase Order Management System. Each screen should help a person understand a record, make a decision or check the result. Use the supplied [ArenaSoftwares](https://www.arenasoftwares.com/) foundations with original procurement layouts, the stacked-order mark and the locally rendered product preview.

## Foundations

The source of truth is [tokens.css](src/styles/tokens.css). Tailwind v4 exposes the theme to utilities. [globals.css](src/styles/globals.css) loads typography, interaction rules and responsive layouts.

| Token family | Intent |
| --- | --- |
| Page and surface | #EEF5FF page, #FFFFFF panels and navigation, #D9DCE5 control borders and #E7E9EF dividers |
| Foreground | #162133 for decisions and values, #3D4556 for supporting text, #646C7E for metadata on white |
| Action | #0B6BD6 with white label, pressed and hover colors derived by mixing. Status text accompanies every semantic color. |
| Type | Instrument Sans Variable with Arial fallback, 400 body, 500 controls, 600 headings. JetBrains Mono Variable for references. The scale in pixels is 12, 14, 15, 17, 18, 19, 30, 44 and 76. Only the public headline reaches 76. Use tabular numerals. |
| Spacing | Space variables span 2–292px. Use 4–10 inside labels, 12–20 for records, 24–44 for sections and 48–132 for public content. Gap, pad and gutter adapt at narrow widths. |
| Radius | 13 and 14px controls, 18 and 20px panels, circle for initials and pill for state labels |
| Elevation | Subtle for ordinary panels, primary for the main action, focus for form rings, overlay for dialogs. Reserve elevated and card shadows for surfaces requiring separation. |
| Motion | 135 and 150ms control feedback, 200ms sidebar, 220ms dialog entry, 250ms reserved for longer transitions. Respect reduced motion and never delay submitting. |

## Components

| Pattern | Anatomy, behavior and limits |
| --- | --- |
| Brand, Sidebar and Navbar | Group authorized links, indicate the current page, expose label and title when collapsed. Desktop preference persists locally. Below 1101px use the native dialog drawer with a close button and Escape. Keep scope-specific search in lists. |
| Button | Primary blue for the main next action, bordered for navigation, danger text for destructive actions. Use a verb and object. Busy controls disable repeat clicks and show a spinner. Use a link for navigation. |
| Input, Select and Fields | Visible labels, required markers, native keyboard input and grouped fieldsets. Reference selectors fetch pages of 25 records and reveal search for larger sets. Allow ID entry only where a lookup is unavailable. Date, decimal, boolean, file, long text and option controls share the same focus ring. |
| Line editor | Show source document, quantity and unit price together. Add and remove individual lines. Show estimates before discounts and taxes and defer totals to the server. Receipt quantities distinguish prior acceptance from this delivery. |
| Modal, ConfirmDialog and Operation | Native modal rendered in a portal, titled with the decision, consequences followed by fields and actions. Close with Escape or Back. Keep focus in the dialog, restore it to its opener where present, prevent dismissal during saving and preserve failures for correction. |
| DataTable, Pagination and SearchBar | Semantic headers, direction labels, bounded server pages and debounced search. Long cells truncate with titles and full detail links. On mobile keep the identity column visible and use local scroll. Compact density is optional. |
| State, Loader and StatusBadge | Stable loading skeleton, specific empty copy, retry for failed queries and a text label with each status color. Never substitute a zero for missing figures. |
| Dashboard and chart | Role-specific counters lead into work queues. Use bars for short series and monthly lines for longer series. Expose a text equivalent in chart values. Aggregates assume one currency because the API does not provide currency buckets. |
| Matching and comparison | Show supplier history, score and explanation beside quote values. Label coverage gaps. Compare ordered, accepted and invoiced values side by side. Explain differences and request an override reason where applicable. |

## Review checklist

- Write short, sentence-case labels. Say “Record payment” because no bank transfer occurs. Reserve technical IDs for traceability. Never add invented trends, decorative controls or unsupported promises.
- At 320–680px stack form fields and keep controls touchable. Test the mobile drawer, tablet widths, 1280px desktop and larger workspaces. Avoid page-level horizontal scrolling.
- Target WCAG 2.2 AA. Check keyboard traversal, skip navigation, dialog focus return, labels, error announcements, contrast, zoom and reduced motion. Automated checks cover a subset of those requirements.
- Before accepting a change, verify the authorized success path, permission refusal, slow and empty responses, validation failures and retry. Confirm decimal conversion, balance updates and cache isolation. Run lint, tests, build and isolated Chrome review. Document limitations in the [Phase 3 checklist](../docs/PHASE3_PROGRESS.md).

### Phase 4 checks

Keep the native dialog and return focus to the drawer opener, including on WebKit pointer activation. Comparison actions require a complete offer. Keep INR totals distinct from counts across currencies. [Browser evidence](../docs/TESTING.md) covers representative screens at eight widths. The palette, typography and spacing tokens are unchanged.
