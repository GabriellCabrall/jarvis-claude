// Vigia: abre o Jarvis quando comeca uma chamada de voz do Claude Code.
// So olha a lista de processos: nao usa audio, microfone nem rede. Nao tem janela.
//   JarvisVigia.exe start   inicia em segundo plano e devolve o controle na hora
// Existe um so por vez, e ele se encerra 1 minuto depois que nao ha mais nenhum claude.exe.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

static class Vigia {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr buf, int len, out int ret);

  static string CommandLine(int pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); // so consulta basica
    if (h == IntPtr.Zero) return null;
    IntPtr buf = Marshal.AllocHGlobal(70000);
    try {
      int ret; if (NtQueryInformationProcess(h, 60, buf, 70000, out ret) != 0) return null;
      return Marshal.PtrToStringUni(Marshal.ReadIntPtr(buf, 8), (ushort)Marshal.ReadInt16(buf, 0) / 2);
    } finally { Marshal.FreeHGlobal(buf); CloseHandle(h); }
  }

  static void OpenJarvis() {
    string root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
    ProcessStartInfo i = new ProcessStartInfo(Path.Combine(root, @"node_modules\electron\dist\electron.exe"), ". --auto");
    i.WorkingDirectory = root; i.UseShellExecute = true;
    try { using (Process.Start(i)) { } } catch { } // sem o Electron na pasta nao ha o que abrir
  }

  static void Main(string[] args) {
    string self = Process.GetCurrentProcess().MainModule.FileName;
    if (args.Length > 0 && args[0] == "start") {
      ProcessStartInfo i = new ProcessStartInfo(self); i.UseShellExecute = true; // nao herda a saida de quem chamou
      using (Process.Start(i)) { }
      return;
    }
    bool first; Mutex only = new Mutex(true, "JarvisVigiaClaude", out first);
    if (!first) return;
    Dictionary<int, bool> known = new Dictionary<int, bool>();
    int idle = 0; // voltas seguidas sem claude.exe; nao usa o relogio, que salta quando o PC dorme
    while (idle < 60) {
      List<int> now = new List<int>(); bool call = false;
      foreach (Process p in Process.GetProcessesByName("claude")) using (p) {
        now.Add(p.Id);
        if (known.ContainsKey(p.Id)) continue;
        string c = CommandLine(p.Id); if (c == null) continue; // tenta de novo na proxima volta
        known[p.Id] = true;
        if (c.IndexOf("--voice-call-helper", StringComparison.OrdinalIgnoreCase) >= 0) call = true;
      }
      foreach (int pid in new List<int>(known.Keys)) if (!now.Contains(pid)) known.Remove(pid);
      idle = now.Count > 0 ? 0 : idle + 1;
      if (call) OpenJarvis(); // uma vez por chamada: se o usuario fechar o Jarvis, ele nao volta
      Thread.Sleep(1000);
    }
    GC.KeepAlive(only);
  }
}
