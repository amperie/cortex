# Project evidence browsing and review audit

The approved journey starts with a project question, opens the exact exchange or result that answers it, and lets the reader follow the evidence into another question. Reviewers configure folder defaults and resolve suggested projects in Admin.

## Layout and usability

Independent review at desktop and phone widths found that system diagnostics obscured filing review on mobile and that the search placeholder clipped. The review task now precedes diagnostics. Search uses a short label and compact responsive controls. Native dialog, keyboard dismissal, focus return after reading and focus recovery after review are covered by the browser journey.

## User-task review

Independent reviewers found that provisional filing looked authoritative and that opening a linked run lost the originating report. Search and detail now identify suggestions and show the original project. Readers can return from a run to the citing report, see why the content was classified, inspect original Markdown, and ask about only the displayed evidence. A stale or revoked selection stops a follow-up before submission. The review screen separates the working scope from each item's source.

## Validation

The full workspace Playwright suite passed eight journeys each at 1440 and 390 CSS pixels using Chromium, the real REST server and disposable PostgreSQL. A separate final classification run passed at 320, 390, 768 and 1440 pixels, including a project declared only in authored Markdown. It verified exact turns, linked runs, original Markdown, folder default changes, human assignment review, stale revisions, permission changes and Ask with a local model unavailable. The classifier receipt was seeded. These results cover the application workflow, not the accuracy of a live model.

Axe-core 4.10.3 reported zero automated violations in 16 scans spanning Find, exchange detail, project review and scoped Ask. Automated scans do not establish screen-reader usability or replace human acceptance testing.

Run the complete set with python test/workspace_browser.py in the test environment with pgserver, psycopg, Playwright and PyYAML. To repeat the additional sweep set CORTEX_TEST_WIDTHS to 1440,390,320,768 and add the classification argument. Set CORTEX_BROWSER to the Chromium executable, CORTEX_AXE_SCRIPT to axe.min.js and CORTEX_SHOTS to a local output directory for screenshots and scan summaries.

[Desktop search](ui-reference/classification/classification-find-1440.png) · [Mobile exchange](ui-reference/classification/classification-exchange-390.png) · [Mobile review](ui-reference/classification/classification-review-390.png) · [Scoped Ask](ui-reference/classification/classification-ask-390.png)
