using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

internal static class WindowsAgent {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, ".agent-status");
    static string Flag(string name) { return Path.Combine(State, name); }

    [STAThread]
    static int Main(string[] args) {
        Directory.CreateDirectory(State);
        if (args.Length == 1 && args[0] == "tray") { ShowTray(); return 0; }
        if (args.Length != 1) return 2;
        var worker = new ProcessStartInfo(args[0], "\"src\\worker.mjs\" \"worker.json\"") {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true
        };
        worker.EnvironmentVariables["CORTEX_AGENT_STATUS_DIR"] = State;
        using (var child = Process.Start(worker)) {
            File.WriteAllText(Flag("worker.pid"), child.Id.ToString());
            try { Process.Start(Application.ExecutablePath, "tray").Dispose(); }
            catch (Exception ex) { File.AppendAllText(Flag("tray-error.log"), ex.Message + Environment.NewLine); }
            child.WaitForExit();
            return child.ExitCode;
        }
    }

    static void ShowTray() {
        bool first;
        using (var mutex = new Mutex(true, @"Local\CortexWindowsAgentTray-" + Root.ToUpperInvariant().GetHashCode(), out first)) {
            if (!first) return;
            File.WriteAllText(Flag("tray.pid"), Process.GetCurrentProcess().Id.ToString());
            using (var logo = new Icon(Path.Combine(Root, "cortex.ico"), SystemInformation.SmallIconSize))
            using (var icon = new NotifyIcon())
            using (var menu = new ContextMenuStrip())
            using (var timer = new System.Windows.Forms.Timer { Interval = 2000 }) {
                var status = menu.Items.Add("Starting");
                var last = menu.Items.Add("Last successful sync: none recorded");
                status.Enabled = last.Enabled = false;
                menu.Items.Add(new ToolStripSeparator());
                var sync = menu.Items.Add("Sync now", null, (s,e) => File.WriteAllText(Flag("sync"), ""));
                var pause = menu.Items.Add("Pause");
                pause.Click += (s,e) => {
                    if (File.Exists(Flag("paused"))) File.Delete(Flag("paused"));
                    else File.WriteAllText(Flag("paused"), "");
                };
                menu.Items.Add("Open logs", null, (s,e) => {
                    var file = Environment.GetEnvironmentVariable("CORTEX_LOG_FILE");
                    var dir = String.IsNullOrEmpty(file) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".cortex", "logs") : Path.GetDirectoryName(Path.GetFullPath(file));
                    Directory.CreateDirectory(dir);
                    Process.Start("explorer.exe", "\"" + dir + "\"");
                });
                menu.Items.Add("Close icon (keep capturing)", null, (s,e) => Application.ExitThread());
                Action refresh = () => {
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
                    if (paused && text != "Paused") text = "Pause requested";
                    if (!paused && File.Exists(Flag("sync"))) text = "Sync queued";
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
