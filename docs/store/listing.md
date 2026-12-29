# Cortex Web Import

Save the current article or public PDF to your own Cortex knowledge navigator. Select a destination account and click Import page to keep source text and a citation. The extension reads the active tab only when you choose to capture it. Requires a running Cortex server and browser access to the destination workspace.

## Reviewer notes

The sole purpose is importing one user-selected webpage or PDF into a user-selected Cortex instance. activeTab and scripting extract visible content on demand. storage saves the selected destination/account locally. Optional host permissions allow the user to grant access to their own HTTPS server or local development server. All executable extension code is bundled.

A temporary tab at the selected Cortex origin submits the capture to its document API and closes. The destination receives the workspace, page URL, title and captured content. Page text and PDFs may contain personal data. The extension has no analytics endpoint. Use a review workspace on a browser-accessible Cortex server for functional testing.
