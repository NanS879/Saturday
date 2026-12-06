param([Parameter(Mandatory=$true)][string]$Handles)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class ChatIdentity { [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid); }'
$result=@(foreach($rawHandle in $Handles.Split(',')) {
 $value=[Int64]::Parse($rawHandle);$handle=[IntPtr]$value;$processId=[uint32]0
 $valid=[ChatIdentity]::IsWindow($handle)
 [ChatIdentity]::GetWindowThreadProcessId($handle,[ref]$processId) | Out-Null
 $process=Get-Process -Id $processId -ErrorAction SilentlyContinue
 [pscustomobject]@{handle=$rawHandle;valid=$valid;minimized=[ChatIdentity]::IsIconic($handle);pid=$processId;process=$process.ProcessName}
})
ConvertTo-Json -InputObject $result -Compress
