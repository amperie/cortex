using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

internal static class WindowsAgent {
    const string Version = "development-build";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, ".agent-status");
    static string Flag(string name) { return Path.Combine(State, name); }

    static string LogDirectory() {
        var file = Environment.GetEnvironmentVariable("CORTEX_LOG_FILE");
        return String.IsNullOrEmpty(file) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".cortex", "logs") : Path.GetDirectoryName(Path.GetFullPath(file));
    }

    [STAThread]
    static int Main(string[] args) {
        Directory.CreateDirectory(State);
        if (args.Length == 2 && args[0] == "tray") {
            int pid;
            if (!Int32.TryParse(args[1], out pid)) return 2;
            try { using (var host = Process.GetProcessById(pid)) {
                if (!String.Equals(host.MainModule.FileName, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase)) return 2;
                ShowTray(host);
            }} catch (ArgumentException) {} catch (InvalidOperationException) {}
            return 0;
        }
        if (args.Length != 1) return 2;
        var worker = new ProcessStartInfo(args[0], "\"src\\worker.mjs\" \"worker.json\"") {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true
        };
        worker.EnvironmentVariables["CORTEX_AGENT_STATUS_DIR"] = State;
        using (var child = Process.Start(worker)) {
            File.WriteAllText(Flag("worker.pid"), child.Id.ToString());
            int pid = Process.GetCurrentProcess().Id;
            string stop = Flag("stop-" + pid);
            File.Delete(stop);
            File.WriteAllText(Flag("host.pid"), pid.ToString());
            try { Process.Start(Application.ExecutablePath, "tray " + pid).Dispose(); }
            catch (Exception ex) { File.AppendAllText(Flag("tray-error.log"), ex.Message + Environment.NewLine); }
            while (!child.WaitForExit(500)) {
                if (File.Exists(stop)) {
                    File.Delete(stop);
                    try {
                        var stopTree = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "taskkill.exe"), "/PID " + child.Id + " /T /F") {
                            UseShellExecute = false, CreateNoWindow = true
                        };
                        using (var killer = Process.Start(stopTree)) killer.WaitForExit();
                    } catch (InvalidOperationException) {}
                    child.WaitForExit();
                    return 0;
                }
            }
            return child.ExitCode;
        }
    }

    static void ShowTray(Process host) {
        bool first;
        using (var mutex = new Mutex(true, @"Local\CortexWindowsAgentTray-" + host.Id, out first)) {
            if (!first) return;
            File.WriteAllText(Flag("tray.pid"), Process.GetCurrentProcess().Id.ToString());
            using (var logo = new Icon(Path.Combine(Root, "cortex.ico"), SystemInformation.SmallIconSize))
            using (var icon = new NotifyIcon())
            using (var menu = new ContextMenuStrip())
            using (var timer = new System.Windows.Forms.Timer { Interval = 2000 }) {
                menu.Items.Add("Cortex agent " + Version).Enabled = false;
                var status = menu.Items.Add("Starting");
                var attempt = menu.Items.Add("Last manual sync");
                attempt.Enabled = false;
                var last = menu.Items.Add("Last successful sync: none recorded");
                status.Enabled = last.Enabled = false;
                menu.Items.Add(new ToolStripSeparator());
                var sync = menu.Items.Add("Sync now", null, (s,e) => {
                    try {
                        File.WriteAllText(Flag("sync"), "");
                        status.Text = "Sync queued";
                    } catch (Exception ex) { MessageBox.Show("Could not queue sync: " + ex.Message); return; }
                    try {
                        Directory.CreateDirectory(LogDirectory());
                        File.AppendAllText(Path.Combine(LogDirectory(),"tray-sync.log"), DateTime.UtcNow.ToString("o") + " Manual sync requested from tray." + Environment.NewLine);
                    } catch (Exception ex) { MessageBox.Show("Sync queued, but the tray log could not be written: " + ex.Message); }
                });
                var pause = menu.Items.Add("Pause");
                pause.Click += (s,e) => {
                    if (File.Exists(Flag("paused"))) File.Delete(Flag("paused"));
                    else File.WriteAllText(Flag("paused"), "");
                };
                menu.Items.Add("Open logs", null, (s,e) => {
                    var dir = LogDirectory();
                    Directory.CreateDirectory(dir);
                    Process.Start("explorer.exe", "\"" + dir + "\"");
                });
                menu.Items.Add("Close icon (keep capturing)", null, (s,e) => Application.ExitThread());
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("Quit agent (stop all agent processes)", null, (s,e) => File.WriteAllText(Flag("stop-" + host.Id), ""));
                menu.Items.Add("Uninstall agent…", null, (s,e) => {
                    if (MessageBox.Show("Stop the Cortex agent and remove its scheduled task? Downloaded files and settings will be kept.",
                        "Uninstall Cortex agent", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                    var cmd = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                        "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + Path.Combine(Root,"windows-agent.ps1") + "\" unregister-tray") {
                        WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true
                    };
                    using (var helper = Process.Start(cmd)) {
                        helper.WaitForExit();
                        if (helper.ExitCode != 0) { MessageBox.Show("Could not remove this agent's scheduled task."); return; }
                    }
                    File.WriteAllText(Flag("stop-" + host.Id), "");
                });
                Action refresh = () => {
                    if (host.HasExited) { Application.ExitThread(); return; }
                    try {
                        using (var child = Process.GetProcessById(Int32.Parse(File.ReadAllText(Flag("worker.pid"))))) {
                            if (child.HasExited) { Application.ExitThread(); return; }
                        }
                    } catch (ArgumentException) { Application.ExitThread(); return; }
                      catch (IOException) { return; }
                      catch (FormatException) { return; }
                    bool paused = File.Exists(Flag("paused"));
                    string text = "Waiting for worker";
                    try { text = File.ReadAllText(Flag("status")).Trim(); } catch (IOException) {}
                    try {
                        var path = Flag("ingest");
                        if (File.GetLastWriteTimeUtc(path) > DateTime.UtcNow.AddSeconds(-45)) {
                            var progress = File.ReadAllText(path).Trim();
                            if (progress.Length > 0) text = progress;
                        }
                    } catch (IOException) {}
                    if (paused && text != "Paused") text = "Pause requested";
                    if (!paused && !text.StartsWith("Ingesting (") && !text.StartsWith("Indexing ·") && File.Exists(Flag("sync"))) text = text == "Syncing" ? "Syncing (next scan queued)" : "Sync queued";
                    try {
                        var path = Flag("last-manual");
                        attempt.Visible = File.Exists(path);
                        if (attempt.Visible) attempt.Text = "Last manual sync: " + File.GetLastWriteTime(path).ToString("g") + " · " + File.ReadAllText(path);
                    } catch (IOException) {}
                    last.Text = "Last successful sync: " + (File.Exists(Flag("success")) ? File.GetLastWriteTime(Flag("success")).ToString("g") : "none recorded");
                    status.Text = text; pause.Text = paused ? "Resume" : "Pause"; sync.Enabled = !paused;
                    string tip = "Cortex: " + text + "\n" + last.Text;
                    icon.Text = tip.Substring(0, Math.Min(63, tip.Length));
                };
                timer.Tick += (s,e) => refresh(); menu.Opening += (s,e) => refresh();
                icon.Icon = logo; icon.ContextMenuStrip = menu;
                refresh(); icon.Visible = true; timer.Start(); Application.Run(); icon.Visible = false;
            }
        }
    }
}
