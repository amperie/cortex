# Install and start the Cortex agent

In **Cortex → Ingest → Agent settings**, select the workstation and workspace, save the settings, and download the configured agent. On that workstation, install Node.js 22.15 or newer and extract the ZIP into a permanent folder. Run the commands below from that folder as the user whose Codex chats you want to import.

| Action | Windows (PowerShell) | macOS (Terminal) |
|---|---|---|
| Install and start | `.\windows-agent.ps1 install` | `sh mac-agent.sh install` |
| Check status | `.\windows-agent.ps1 status` | `sh mac-agent.sh status` |
| Start an installed agent | `.\windows-agent.ps1 start` | `sh mac-agent.sh start` |
| Stop | `.\windows-agent.ps1 stop` | `sh mac-agent.sh stop` |
| Scan and upload once | `node upload-now.mjs` | `node upload-now.mjs` |
| Uninstall | `.\windows-agent.ps1 uninstall` | `sh mac-agent.sh uninstall` |

For an immediate test, stop the background agent if it is running, then run `node upload-now.mjs` from the extracted folder. It scans once, uploads pending changes using the saved settings, and exits. Use the start command above to resume background monitoring.

Windows registers a per-user scheduled task. macOS registers a per-user LaunchAgent. The **Start at workstation logon** setting controls whether the agent starts at future logins. After the first scan, open **Ingest → Refresh sources** and look for the Codex library with your device name.
