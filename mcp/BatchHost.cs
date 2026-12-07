using System;
using System.IO;
using System.Runtime.InteropServices;

// Load the LuaJIT binary shipped with this exact PoB release.
internal static class BatchHost {
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SetDllDirectory(string path);
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern IntPtr luaL_newstate();
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern void luaL_openlibs(IntPtr state);
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern int luaL_loadfile(IntPtr state, string path);
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern int lua_pcall(IntPtr state, int args, int results, int handler);
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern IntPtr lua_tolstring(IntPtr state, int index, IntPtr length);
    [DllImport("lua51", CallingConvention = CallingConvention.Cdecl)] private static extern void lua_close(IntPtr state);

    private static int Main() {
        string root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
        Directory.SetCurrentDirectory(root);
        if (!SetDllDirectory(root)) return 1;
        IntPtr state = luaL_newstate();
        if (state == IntPtr.Zero) return 1;
        try {
            luaL_openlibs(state);
            int err = luaL_loadfile(state, "MCP/Batch.lua");
            if (err == 0) err = lua_pcall(state, 0, 0, 0);
            if (err != 0) Console.Error.WriteLine(Marshal.PtrToStringAnsi(lua_tolstring(state, -1, IntPtr.Zero)));
            return err;
        } finally {
            lua_close(state);
        }
    }
}
