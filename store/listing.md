# Cortex Web Import

Save the current article or public PDF to your own Cortex knowledge navigator. Select a destination account and click Import page to keep source text and a citation. The extension reads the active tab only when you choose to capture it. Requires a running Cortex server and an import credential from its operator.

## Reviewer notes

The sole purpose is importing one user-selected webpage or PDF into a user-selected Cortex instance. activeTab and scripting extract visible content on demand. storage saves the selected destination/account locally and the credential in session storage. Optional host permissions allow the user to grant access to their own HTTPS server or local development server. All executable extension code is bundled.

The destination receives authentication information, website content and the selected page URL. Page text and PDFs may contain personal data. The extension has no analytics endpoint. Use a review-only Cortex account for functional testing; never supply a production administrator credential.
