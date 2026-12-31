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

For an immediate scan, select the device under **Ingest → Agent settings** and click **Upload now**. The running agent scans with its saved settings and checkpoint. A busy agent finishes its current pass first. An offline agent picks up the request when it reconnects. For a foreground test with the background agent stopped, run `node upload-now.mjs` from the extracted folder.

Windows registers a per-user scheduled task. macOS registers a per-user LaunchAgent. The **Start at workstation logon** setting controls whether the agent starts at future logins. After the first scan, open **Ingest → Refresh sources** and look for the Codex library with your device name.

On Windows the task starts silently. Open **^** by the clock and right-click the Cortex icon for the current state and the last successful sync in local time. **Sync now** queues a scan on the existing worker. **Pause** lets an active pass finish and persists across restarts. **Resume** starts polling again. **Open logs** opens the agent log folder. **Close icon** leaves capture running. Use `.\windows-agent.ps1 tray` to reopen it. Windows controls icon placement. If it appears beside the clock, drag it into the **^** overflow.

The ZIP records the agent build in `VERSION.txt`. The Windows tray menu shows the running build. **Quit agent (stop all agent processes)** ends this installation’s worker, active upload subprocesses, launcher and tray until the task starts again. **Uninstall agent** asks for confirmation, then stops capture and removes the scheduled task. The extracted package and local settings stay on disk. Task Manager normally shows two CortexAgent processes: the worker launcher and its tray interface.

During a manual ingest, the Windows tray shows completed items across the job’s selected sources. Sources that discover files or records during import show “counting total” until the total is known. A resumed chat ingest includes previously completed chats. Independent watched-folder scans run after this workstation finishes its selected-chat upload.
