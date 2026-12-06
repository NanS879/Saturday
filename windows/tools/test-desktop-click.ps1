param([int]$X,[int]$Y,[string]$ExpectedTarget,[ValidateSet('move','click')][string]$Mode='click')
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class SaturdayTestClick {
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
  [DllImport("user32.dll")] static extern bool GetCursorPos(out Point pt);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point pt);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);
  public static void Run(int x,int y,string expected,bool click) {
    SetThreadDpiAwarenessContext(new IntPtr(-4));
    Point old; GetCursorPos(out old);
    try {
      SetCursorPos(x,y); Thread.Sleep(160);
      if(click) {
        long target=GetAncestor(WindowFromPoint(new Point{x=x,y=y}),2).ToInt64();
        if(target.ToString()!=expected) throw new Exception("Refusing click: test window is not under the pointer");
        mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(25); mouse_event(4,0,0,0,UIntPtr.Zero);
        Thread.Sleep(80);
      }
    } finally { SetCursorPos(old.x,old.y); }
  }
}
'@
[SaturdayTestClick]::Run($X,$Y,$ExpectedTarget,($Mode -eq 'click'))
