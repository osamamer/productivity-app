param(
    [ValidateSet('Watch', 'Minimize', 'Close', 'Kill')][string]$Action = 'Watch',
    [int]$ParentPid
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class ClaritardWindows {
    private delegate bool Callback(IntPtr handle, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Callback callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder text, int capacity);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr handle, int command);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr handle, uint command, IntPtr wparam, IntPtr lparam);

    public class Window {
        public IntPtr Handle;
        public uint Pid;
        public bool Minimized;
        public bool Focused;
        public string Title;
    }

    public static List<Window> List() {
        var windows = new List<Window>();
        var foreground = GetForegroundWindow();
        EnumWindows((handle, data) => {
            if (!IsWindowVisible(handle)) return true;
            var title = new StringBuilder(1024);
            if (GetWindowText(handle, title, title.Capacity) == 0) return true;
            uint pid;
            GetWindowThreadProcessId(handle, out pid);
            windows.Add(new Window {
                Handle = handle, Pid = pid, Minimized = IsIconic(handle),
                Focused = handle == foreground, Title = title.ToString()
            });
            return true;
        }, IntPtr.Zero);
        return windows;
    }

    public static bool Minimize(IntPtr handle) { return ShowWindowAsync(handle, 6); }
    public static bool Close(IntPtr handle) { return PostMessage(handle, 0x0010, IntPtr.Zero, IntPtr.Zero); }
}
'@

$session = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
function Read-AppProcess($process) {
    try {
        if ($process.SessionId -ne $session -or !$process.Path) { return }
        @{
            pid = $process.Id
            executable = $process.Path
            stamp = $process.StartTime.ToUniversalTime().Ticks.ToString()
        }
    } catch [System.InvalidOperationException], [System.ComponentModel.Win32Exception] {
        # The app exited or this account cannot inspect it.
    }
}

if ($Action -eq 'Watch') {
    $parentProcess = [System.Diagnostics.Process]::GetProcessById($ParentPid)
    $null = $parentProcess.Handle
    while (!$parentProcess.HasExited) {
        $windows = [ClaritardWindows]::List()
        $apps = @{}
        foreach ($window in $windows) {
            if (!$apps.ContainsKey($window.Pid)) {
                $process = Get-Process -Id $window.Pid -ErrorAction SilentlyContinue
                $apps[$window.Pid] = if ($process) { Read-AppProcess $process }
            }
        }
        # Keep Firefox's helper processes available for closing the browser at a URL deadline.
        foreach ($process in @(Get-Process -Name firefox -ErrorAction SilentlyContinue)) {
            if (!$apps.ContainsKey($process.Id)) { $apps[$process.Id] = Read-AppProcess $process }
        }
        $visible = @(
            foreach ($window in $windows) {
                if ($apps[$window.Pid]) {
                    @{
                        pid = $window.Pid
                        minimized = $window.Minimized
                        focused = $window.Focused
                        title = if ($window.Focused) { $window.Title } else { '' }
                    }
                }
            }
        )
        $sample = @{ processes = @($apps.Values | Where-Object { $_ }); windows = $visible }
        [Console]::WriteLine((ConvertTo-Json -InputObject $sample -Depth 4 -Compress))
        Start-Sleep -Milliseconds 700
    }
    exit
}

# Read explicit process identities from stdin. Re-check full path, process start time and
# session at the point of action so a PID reused since the last sample is never targeted.
$targets = ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$windows = if ($Action -ne 'Kill') { [ClaritardWindows]::List() }
$count = 0
foreach ($target in $targets) {
    $process = Get-Process -Id $target.pid -ErrorAction SilentlyContinue
    if (!$process) { continue }
    $current = Read-AppProcess $process
    if (!$current -or $current.stamp -ne $target.stamp -or $current.executable -ne $target.executable) { continue }
    if ($Action -eq 'Kill') {
        try { $process.Kill(); $count++ } catch [System.InvalidOperationException], [System.ComponentModel.Win32Exception] {}
    } else {
        foreach ($window in $windows) {
            if ($window.Pid -ne $target.pid) { continue }
            if ($Action -eq 'Minimize' -and [ClaritardWindows]::Minimize($window.Handle)) { $count++ }
            if ($Action -eq 'Close' -and [ClaritardWindows]::Close($window.Handle)) { $count++ }
        }
    }
}
[Console]::WriteLine($count)
