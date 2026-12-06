param(
  [Parameter(Mandatory=$true)][Int64]$Hwnd,
  [Parameter(Mandatory=$true)][ValidateSet('up','down')][string]$Direction,
  [uint32]$ExpectedPid = 0
)

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class ChatWindowInput {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, int data, UIntPtr extraInfo);
}
'@

$window = [IntPtr]$Hwnd
if (-not [ChatWindowInput]::IsWindow($window)) { exit 2 }
$currentProcessId=[uint32]0
[ChatWindowInput]::GetWindowThreadProcessId($window,[ref]$currentProcessId) | Out-Null
if ($ExpectedPid -eq 0 -or $currentProcessId -ne $ExpectedPid) { exit 5 }
[ChatWindowInput]::SetForegroundWindow($window) | Out-Null
Start-Sleep -Milliseconds 80
if ([ChatWindowInput]::GetForegroundWindow() -ne $window) { exit 3 }
$rect = New-Object ChatWindowInput+RECT
if (-not [ChatWindowInput]::GetWindowRect($window, [ref]$rect)) { exit 4 }
$x = [int]($rect.Left + ($rect.Right - $rect.Left) * 0.73)
$y = [int]($rect.Top + ($rect.Bottom - $rect.Top) * 0.47)
[ChatWindowInput]::SetCursorPos($x, $y) | Out-Null
$delta = if ($Direction -eq 'up') { 480 } else { -480 }
[ChatWindowInput]::mouse_event(0x0800, 0, 0, $delta, [UIntPtr]::Zero)
