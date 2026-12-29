# Pull files from Google Drive

Record the acquisition path when comparing imports. The 51-chat replay used a frozen mounted-Drive inventory of 282 files and 18 folders. Of the files, 250 supplied extracted content, 22 were archive-only and ten Google-native entries supplied metadata only. This qualifies the mounted input path. Direct OAuth synchronization requires its own enrollment and verification.


## Connect from Imports

Open **Imports → Google Drive → Connect Google Drive**, sign in to Google, search for the folder, and pick a destination Cortex account. **Open folder in Drive** helps distinguish folders with the same name. Confirm with **Import this folder**. The first import queues immediately. Cortex checks connected folders every five minutes while the server runs and shows counts or a failure beside each folder. Disconnecting stops future checks and retains the archive. One folder enrollment is supported per destination account.

### One-time setup for the administrator

1. Serve Cortex over HTTPS or use localhost for development. In Google Cloud, enable the Google Drive and Docs APIs, configure the OAuth consent screen, and create a **Web application** OAuth client. For a Google app in testing, add the intended Google accounts as test users.
2. In **Imports → Google Drive → Set up Google sign-in**, copy the displayed callback URL into the Google client's authorized redirect URIs. Enter the client ID and secret in Cortex and choose **Save setup**. To rotate the Google secret, update the same client in this panel.
3. The server container includes the importer. For native development, install `deploy/google-drive-requirements.txt` in a Python environment and set `CORTEX_DRIVE_PYTHON` to its Python executable if it is not the default `python`. The worker uses the server's existing database connection.

The browser receives a temporary sign-in cookie. Cortex stores the client secret and offline credentials encrypted in PostgreSQL. Set a stable, private `CORTEX_DRIVE_SECRET_KEY` before first use, or keep the existing administrator token stable because it supplies the default encryption key. In-flight sign-ins expire after a server restart and must be restarted. Completed connections survive restarts. To revoke Google's authorization as well as disconnecting Cortex, remove the app in the Google account's third-party connections.

The folder browser uses Google's read-only Drive scope. Google authorizes access at the Google-account level. The folder selection limits what Cortex imports. [Google web-server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server)

## MCP access

The admin MCP profile advertises `memory_drive_status`, `memory_drive_setup`, `memory_drive_start`, `memory_drive_claim`, `memory_drive_folders`, `memory_drive_connect`, and `memory_drive_disconnect`. Configure the MCP client's Cortex URL with the public HTTPS origin for OAuth setup. Use the sign-in page returned by `memory_drive_start` for Google consent. After signing in, choose **Create one-time code for MCP folder selection** and pass the code to `memory_drive_claim`. The same MCP session can then browse folders and enroll one in its configured Cortex account. The code expires with the folder-selection session and can be claimed once. Google access and refresh tokens stay in the backend.

## Service account and command-line import

Use a dedicated Google service account with the Drive and Docs APIs enabled. Share only the enrolled files or folders with that account as a Viewer. Everyone with access to the destination Cortex account can potentially read the imported text. The connector does not replicate individual Google user permissions.

Install the connector dependencies in a Python virtual environment with `python -m pip install -r deploy/google-drive-requirements.txt`. Set `GOOGLE_APPLICATION_CREDENTIALS` to the credential file outside the checkout and `DATABASE_URL` to the migrated Cortex database. The connector requests the Drive read-only scope.

Save an enrollment file such as `drive.json`, replacing the example values with the destination account and the IDs from the Google Drive URLs.

```json
{"account":"research-drive","roots":["YOUR_FOLDER_OR_FILE_ID"]}
```

For a shared drive, add `"shared_drive":"YOUR_SHARED_DRIVE_ID"`. Use one enrollment per Cortex account. Folder enrollment includes descendants. Shortcuts do not expand the scope.

Run `python deploy/google_drive_sync.py drive.json`. Schedule the same command periodically to pull subsequent changes. Use `--reconcile` to scan immediately. Each successful transaction saves its checkpoint. A relevant change triggers a scoped inventory check. Unchanged versions skip extraction. Files removed from the enrolled scope are withdrawn after a successful reconciliation.

Open **Imports** and filter for Google Drive. Search passages under the destination account and the filed project. Folders support the same [metadata.md descriptions and filing rules](README.md#folder-descriptions-and-filing) as local sources. Files without an assigned project appear under **Unassigned**. Enroll the Drive folder once, even when several authors write to it through Drive for desktop. The archive keeps the Drive file ID, source URL when provided, and extracted text. Docs contribute one passage source page per tab, PDFs one per page, and UTF-8 text files one per file. Sheets and Slides use their PDF export. Images and other unsupported formats contribute metadata only. Scanned PDFs have no OCR. Reads are limited to 10 MB, 500 PDF pages and 1.5 million extracted characters per file.
