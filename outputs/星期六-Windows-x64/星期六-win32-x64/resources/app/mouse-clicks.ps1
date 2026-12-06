$ErrorActionPreference = 'Stop'
# Owned, notification-only Win32 adapter. No keyboard, movement, titles or content.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Collections.Concurrent;
using System.Threading;
public static class SaturdayMouseClicks {
  [StructLayout(LayoutKind.Sequential)] struct Point { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct Mouse { public Point pt; public uint data, flags, time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr hwnd; public uint msg; public UIntPtr w; public IntPtr l; public uint time; public Point pt; public uint priv; }
  delegate IntPtr Callback(int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll", SetLastError=true)] static extern IntPtr SetWindowsHookEx(int id, Callback cb, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport("user32.dll")] static extern int GetMessage(out Message msg, IntPtr hwnd, uint min, uint max);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, UIntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point pt);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  static readonly ConcurrentQueue<string> queue = new ConcurrentQueue<string>();
  static readonly Callback callback = OnMouse;
  static IntPtr hook;
  static IntPtr OnMouse(int code, IntPtr w, IntPtr l) {
    if (code >= 0) {
      int message = w.ToInt32();
      bool down = message==0x201 || message==0x204 || message==0x207 || message==0x20B;
      bool up = message==0x202 || message==0x205 || message==0x208 || message==0x20C;
      if (down || up) {
        Mouse mouse = (Mouse)Marshal.PtrToStructure(l, typeof(Mouse));
        long target = GetAncestor(WindowFromPoint(mouse.pt), 2).ToInt64();
        queue.Enqueue("{\"kind\":\""+(down?"down":"up")+"\",\"x\":"+mouse.pt.x+",\"y\":"+mouse.pt.y+",\"target\":\""+target+"\"}");
      }
    }
    return CallNextHookEx(hook, code, w, l);
  }
  public static void Run() {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
    uint thread = GetCurrentThreadId();
    Message msg;
    hook = SetWindowsHookEx(14, callback, GetModuleHandle(null), 0);
    if (hook==IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    using (var timer = new Timer(_ => { string line; while(queue.TryDequeue(out line)) { try { Console.WriteLine(line); } catch {} } }, null, 10, 10)) {
      // Parent closes stdin on exit. No orphan hook if the parent terminates.
      var parent = new Thread(() => { try { while(Console.Read()!=-1) {} } catch {} PostThreadMessage(thread,0x12,UIntPtr.Zero,IntPtr.Zero); });
      parent.IsBackground=true; parent.Start();
      Console.WriteLine("{\"ready\":true}");
      try { while(GetMessage(out msg,IntPtr.Zero,0,0)>0) {} }
      finally { UnhookWindowsHookEx(hook); }
    }
  }
}
'@
[SaturdayMouseClicks]::Run()
