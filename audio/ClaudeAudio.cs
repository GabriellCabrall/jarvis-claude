// Mede volume e espectro do som de processos claude.exe (process loopback do WASAPI).
// Tudo em memoria: nao grava audio, nao abre o microfone e nao usa a rede.
//   ClaudeAudio.exe list                 lista quem esta tocando som
//   ClaudeAudio.exe watch [--system]     emite uma linha JSON por quadro na saida padrao
// Compilado com o csc.exe do .NET Framework (C# 5), que ja vem no Windows.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
  [PreserveSig] int GetCount(out int n);
  [PreserveSig] int Item(int i, out IMMDevice d);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  [PreserveSig] int GetAudioSessionControl(IntPtr g, int f, out IntPtr s);
  [PreserveSig] int GetSimpleAudioVolume(IntPtr g, int f, out IntPtr v);
  [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  [PreserveSig] int GetCount(out int n);
  [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s);
}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int s);
  [PreserveSig] int GetDisplayName(out IntPtr p);
  [PreserveSig] int SetDisplayName(IntPtr p, IntPtr c);
  [PreserveSig] int GetIconPath(out IntPtr p);
  [PreserveSig] int SetIconPath(IntPtr p, IntPtr c);
  [PreserveSig] int GetGroupingParam(out Guid g);
  [PreserveSig] int SetGroupingParam(IntPtr g, IntPtr c);
  [PreserveSig] int RegisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int UnregisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int GetSessionIdentifier(out IntPtr p);
  [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr p);
  [PreserveSig] int GetProcessId(out uint pid);
}
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float p); }

[ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioClient {
  [PreserveSig] int Initialize(int share, uint flags, long buf, long period, IntPtr fmt, IntPtr session);
  [PreserveSig] int GetBufferSize(out uint n);
  [PreserveSig] int GetStreamLatency(out long l);
  [PreserveSig] int GetCurrentPadding(out uint n);
  [PreserveSig] int IsFormatSupported(int share, IntPtr fmt, out IntPtr closest);
  [PreserveSig] int GetMixFormat(out IntPtr fmt);
  [PreserveSig] int GetDevicePeriod(out long a, out long b);
  [PreserveSig] int Start();
  [PreserveSig] int Stop();
  [PreserveSig] int Reset();
  [PreserveSig] int SetEventHandle(IntPtr h);
  [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioCaptureClient {
  [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong pos, out ulong qpc);
  [PreserveSig] int ReleaseBuffer(uint frames);
  [PreserveSig] int GetNextPacketSize(out uint frames);
}
[ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IActivateAudioInterfaceAsyncOperation {
  [PreserveSig] int GetActivateResult(out int hr, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IActivateAudioInterfaceCompletionHandler {
  [PreserveSig] int ActivateCompleted(IActivateAudioInterfaceAsyncOperation op);
}
[ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAgileObject { }

class Handler : IActivateAudioInterfaceCompletionHandler, IAgileObject {
  public ManualResetEvent Done = new ManualResetEvent(false);
  public int Hr = -1; public object Obj;
  public int ActivateCompleted(IActivateAudioInterfaceAsyncOperation op) {
    try { int hr; object o; int r = op.GetActivateResult(out hr, out o); Hr = r != 0 ? r : hr; Obj = o; }
    catch (Exception e) { Hr = Marshal.GetHRForException(e); }
    Done.Set(); return 0;
  }
}

class Session { public int Pid; public string Name; public int State; public float Peak; }

class Capture {
  [DllImport("Mmdevapi.dll", ExactSpelling = true)]
  static extern int ActivateAudioInterfaceAsync([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid iid,
    IntPtr pars, IActivateAudioInterfaceCompletionHandler h, out IActivateAudioInterfaceAsyncOperation op);

  public const int Rate = 48000, N = 2048;
  public int Pid; public string Error; public volatile bool Stop; public bool Alive = true;
  public int LastData = Environment.TickCount - 100000;
  public DateTime LastSeen = DateTime.UtcNow;
  float[] ring = new float[N]; int pos; object gate = new object();
  bool exclude;

  // exclude = true capta tudo MENOS a arvore do pid (usado para "som do sistema todo")
  public Capture(int pid, bool exclude) {
    Pid = pid; this.exclude = exclude;
    Thread t = new Thread(Run); t.IsBackground = true; t.SetApartmentState(ApartmentState.MTA); t.Start();
  }
  static void Check(int hr, string what) { if (hr < 0) throw new Exception(what + " 0x" + hr.ToString("X8")); }

  void Run() {
    IAudioClient client = null;
    try {
      IntPtr pars = Marshal.AllocHGlobal(12);
      Marshal.WriteInt32(pars, 0, 1); Marshal.WriteInt32(pars, 4, Pid); Marshal.WriteInt32(pars, 8, exclude ? 1 : 0);
      IntPtr pv = Marshal.AllocHGlobal(24);
      for (int i = 0; i < 24; i++) Marshal.WriteByte(pv, i, 0);
      Marshal.WriteInt16(pv, 0, 65); Marshal.WriteInt32(pv, 8, 12); Marshal.WriteIntPtr(pv, 16, pars);
      Guid iid = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
      Handler h = new Handler(); IActivateAudioInterfaceAsyncOperation op;
      Check(ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref iid, pv, h, out op), "ActivateAudioInterfaceAsync");
      if (!h.Done.WaitOne(5000)) throw new Exception("ativacao nao respondeu");
      Check(h.Hr, "ativacao"); GC.KeepAlive(op);
      Marshal.FreeHGlobal(pv); Marshal.FreeHGlobal(pars);
      client = (IAudioClient)h.Obj;

      IntPtr f = Marshal.AllocHGlobal(18); // WAVEFORMATEX: float 32 bits, estereo, 48 kHz
      Marshal.WriteInt16(f, 0, 3); Marshal.WriteInt16(f, 2, 2); Marshal.WriteInt32(f, 4, Rate);
      Marshal.WriteInt32(f, 8, Rate * 8); Marshal.WriteInt16(f, 12, 8); Marshal.WriteInt16(f, 14, 32); Marshal.WriteInt16(f, 16, 0);
      Check(client.Initialize(0, 0x80000000u | 0x20000u | 0x40000u, 200000, 0, f, IntPtr.Zero), "Initialize");
      Marshal.FreeHGlobal(f);
      AutoResetEvent ev = new AutoResetEvent(false);
      Check(client.SetEventHandle(ev.SafeWaitHandle.DangerousGetHandle()), "SetEventHandle");
      Guid cid = new Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"); object co;
      Check(client.GetService(ref cid, out co), "GetService");
      IAudioCaptureClient cap = (IAudioCaptureClient)co;
      Check(client.Start(), "Start");
      float[] tmp = new float[9600];
      while (!Stop) {
        ev.WaitOne(100);
        uint next;
        while (true) {
          Check(cap.GetNextPacketSize(out next), "GetNextPacketSize"); if (next == 0) break;
          IntPtr data; uint frames, flags; ulong a, b;
          Check(cap.GetBuffer(out data, out frames, out flags, out a, out b), "GetBuffer");
          int n = (int)frames * 2; if (tmp.Length < n) tmp = new float[n];
          bool silent = (flags & 2) != 0;
          if (!silent) Marshal.Copy(data, tmp, 0, n);
          lock (gate) {
            for (int i = 0; i < n; i += 2) { ring[pos] = silent ? 0f : (tmp[i] + tmp[i + 1]) * 0.5f; pos = (pos + 1) % N; }
            LastData = Environment.TickCount;
          }
          Check(cap.ReleaseBuffer(frames), "ReleaseBuffer");
        }
      }
      GC.KeepAlive(ev);
    } catch (Exception e) { Error = e.Message; }
    try { if (client != null) client.Stop(); } catch { }
    Alive = false;
  }
  public void AddTo(float[] mix) {
    lock (gate) {
      if (Environment.TickCount - LastData > 80) return;
      for (int i = 0; i < N; i++) mix[i] += ring[(pos + i) % N];
    }
  }
}

static class Program {
  static CultureInfo Inv = CultureInfo.InvariantCulture;
  static object outLock = new object();

  static string NameOf(int pid) {
    try { using (Process p = Process.GetProcessById(pid)) return p.ProcessName; } catch { return ""; }
  }
  static List<Session> Sessions() {
    List<Session> r = new List<Session>();
    IMMDeviceEnumerator en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDeviceCollection col; if (en.EnumAudioEndpoints(0, 1, out col) < 0) return r; // 0 = so saidas de som
    int nd; col.GetCount(out nd);
    for (int d = 0; d < nd; d++) {
      IMMDevice dev; if (col.Item(d, out dev) < 0) continue;
      Guid iid = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"); object o;
      if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) < 0) continue;
      IAudioSessionEnumerator se; if (((IAudioSessionManager2)o).GetSessionEnumerator(out se) < 0) continue;
      int ns; se.GetCount(out ns);
      for (int i = 0; i < ns; i++) {
        object so; if (se.GetSession(i, out so) < 0) continue;
        Session s = new Session(); uint pid;
        IAudioSessionControl2 c = (IAudioSessionControl2)so;
        c.GetProcessId(out pid); c.GetState(out s.State); s.Pid = (int)pid; s.Name = NameOf(s.Pid);
        IAudioMeterInformation m = so as IAudioMeterInformation; if (m != null) m.GetPeakValue(out s.Peak);
        r.Add(s);
      }
    }
    return r;
  }

  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  // Para arrastar o Jarvis: avisa so quando o Ctrl ou o botao principal do mouse muda. Nenhuma outra tecla e lida.
  static void WatchMouse() {
    int last = -1;
    while (true) {
      bool ctrl = (GetAsyncKeyState(0x11) & 0x8000) != 0, down = (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1) & 0x8000) != 0;
      int now = (ctrl ? 1 : 0) + (down ? 2 : 0);
      if (now != last) { last = now; Emit("{\"ctrl\":" + (ctrl ? "true" : "false") + ",\"down\":" + (down ? "true" : "false") + "}"); }
      Thread.Sleep(15);
    }
  }

  static void Emit(string s) { lock (outLock) { Console.Out.Write(s + "\n"); Console.Out.Flush(); } }

  static void Fft(double[] re, double[] im) {
    int n = re.Length;
    for (int i = 1, j = 0; i < n; i++) {
      int bit = n >> 1; for (; (j & bit) != 0; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { double t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (int len = 2; len <= n; len <<= 1) {
      double ang = -2 * Math.PI / len;
      for (int i = 0; i < n; i += len) for (int k = 0; k < len / 2; k++) {
        double wr = Math.Cos(ang * k), wi = Math.Sin(ang * k); int u = i + k, v = u + len / 2;
        double xr = re[v] * wr - im[v] * wi, xi = re[v] * wi + im[v] * wr;
        re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi;
      }
    }
  }

  static int Main(string[] args) {
    string mode = args.Length > 0 ? args[0] : "list";
    if (mode == "list") {
      Console.WriteLine("PID\tESTADO\tPICO\tPROCESSO");
      for (int k = 0; k < 20; k++) {
        foreach (Session s in Sessions())
          if (s.State == 1 || k == 0) Console.WriteLine(s.Pid + "\t" + (s.State == 1 ? "ativo" : "parado") + "\t" + s.Peak.ToString("0.000", Inv) + "\t" + s.Name);
        Thread.Sleep(250);
      }
      return 0;
    }
    bool system = Array.IndexOf(args, "--system") >= 0;
    // Encerra junto com o app: a entrada padrao fecha quando o processo pai termina.
    Thread w = new Thread(delegate() { try { while (Console.In.Read() >= 0) { } } catch { } Environment.Exit(0); });
    w.IsBackground = true; w.Start();
    if (Array.IndexOf(args, "--mouse") >= 0) { Thread mt = new Thread(WatchMouse); mt.IsBackground = true; mt.Start(); }

    Dictionary<int, Capture> caps = new Dictionary<int, Capture>();
    string procName = "claude"; // --name= serve so para testes
    foreach (string a in args) if (a.StartsWith("--name=")) procName = a.Substring(7);
    List<int> calls = new List<int>(); // processos que ja tocaram som: quando terminam, a chamada acabou
    Dictionary<int, DateTime> retry = new Dictionary<int, DateTime>();
    int self = Process.GetCurrentProcess().Id;
    DateTime nextScan = DateTime.MinValue;
    const int B = 32; double[] re = new double[Capture.N], im = new double[Capture.N];
    while (true) {
      DateTime now = DateTime.UtcNow;
      if (now >= nextScan) {
        nextScan = now.AddMilliseconds(400);
        List<int> want = new List<int>();
        if (system) want.Add(self);
        try {
          foreach (Session s in Sessions())
            if (s.State == 1 && s.Name.Equals(procName, StringComparison.OrdinalIgnoreCase)) {
              if (!calls.Contains(s.Pid)) calls.Add(s.Pid); // tambem com o som do PC inteiro, para saber quando a chamada acaba
              if (!system && !want.Contains(s.Pid)) want.Add(s.Pid);
            }
        } catch (Exception e) { Emit("{\"error\":\"sessoes: " + e.GetType().Name + "\"}"); }
        foreach (int pid in new List<int>(calls)) if (NameOf(pid) == "") {
          calls.Remove(pid);
          Capture dead; if (caps.TryGetValue(pid, out dead)) { dead.Stop = true; caps.Remove(pid); }
          want.Remove(pid);
          Emit("{\"ended\":" + pid + ",\"left\":" + calls.Count + "}");
        }
        foreach (int pid in want) {
          Capture c; DateTime at;
          if (caps.TryGetValue(pid, out c)) { c.LastSeen = now; continue; }
          if (retry.TryGetValue(pid, out at) && now < at) continue;
          caps[pid] = new Capture(pid, system);
          Emit("{\"capture\":" + pid + "}");
        }
        foreach (int pid in new List<int>(caps.Keys)) {
          Capture c = caps[pid];
          if (!c.Alive) {
            if (c.Error != null) Emit("{\"error\":\"" + c.Error.Replace("\\", "/").Replace("\"", "'") + "\",\"pid\":" + pid + "}");
            caps.Remove(pid); retry[pid] = now.AddSeconds(3);
          } else if ((now - c.LastSeen).TotalSeconds > 5) { c.Stop = true; caps.Remove(pid); Emit("{\"release\":" + pid + "}"); }
        }
      }
      if (caps.Count == 0) { Thread.Sleep(100); continue; }

      float[] mix = new float[Capture.N];
      foreach (Capture c in caps.Values) c.AddTo(mix);
      double sum = 0; int m = 1024; // volume: so os ultimos ~21 ms, para reagir rapido
      for (int i = Capture.N - m; i < Capture.N; i++) sum += mix[i] * mix[i];
      double rms = Math.Sqrt(sum / m);
      StringBuilder sb = new StringBuilder("{\"rms\":" + rms.ToString("0.00000", Inv) + ",\"bands\":[");
      for (int i = 0; i < Capture.N; i++) { re[i] = mix[i] * (0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (Capture.N - 1))); im[i] = 0; }
      Fft(re, im);
      for (int b = 0; b < B; b++) { // 32 faixas em escala logaritmica, de 80 Hz a 9 kHz
        double f0 = 80 * Math.Pow(9000.0 / 80, b / (double)B), f1 = 80 * Math.Pow(9000.0 / 80, (b + 1) / (double)B);
        int k0 = Math.Max(1, (int)(f0 * Capture.N / Capture.Rate)), k1 = Math.Max(k0 + 1, (int)(f1 * Capture.N / Capture.Rate));
        double mx = 0; for (int k = k0; k < k1; k++) mx = Math.Max(mx, Math.Sqrt(re[k] * re[k] + im[k] * im[k]) * 4 / Capture.N);
        double v = mx < 1e-6 ? 0 : (20 * Math.Log10(mx) + 70) / 55; // -70..-15 dB vira 0..1
        if (b > 0) sb.Append(','); sb.Append(Math.Max(0, Math.Min(1, v)).ToString("0.000", Inv));
      }
      Emit(sb.Append("]}").ToString());
      Thread.Sleep(15);
    }
  }
}
