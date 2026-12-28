// Versao para Mac do leitor de audio e do vigia, em um programa so (Core Audio taps, macOS 14.2+).
// Tudo em memoria: nao grava audio, nao abre o microfone e nao usa a rede.
//   JarvisMac list                         lista quem usa som e quais processos do Claude Code existem
//   JarvisMac watch [--system] [--mouse]   emite uma linha JSON por quadro na saida padrao
//   JarvisMac start                        inicia o vigia em segundo plano e devolve o controle na hora
//   JarvisMac vigia                        o vigia: abre o Jarvis quando comeca uma chamada de voz
import CoreAudio
import CoreGraphics
import Darwin
import Foundation

// ---------- Processos do Claude Code ----------

struct Info { var claude = false; var call = false }

// Caminho do programa e argumentos. Volta nil se o processo sumiu ou e de outro usuario.
func commandLine(_ pid: pid_t) -> [String]? {
  var mib: [Int32] = [CTL_KERN, KERN_PROCARGS2, pid]
  var size = 0
  guard sysctl(&mib, 3, nil, &size, nil, 0) == 0, size > 4 else { return nil }
  var buf = [UInt8](repeating: 0, count: size)
  guard sysctl(&mib, 3, &buf, &size, nil, 0) == 0, size > 4 else { return nil }
  let argc = Int(buf[0]) | Int(buf[1]) << 8 | Int(buf[2]) << 16 | Int(buf[3]) << 24
  var i = 4
  func next() -> String {
    let from = i
    while i < size && buf[i] != 0 { i += 1 }
    let s = String(decoding: buf[from..<i], as: UTF8.self)
    i += 1
    return s
  }
  var out = [next()]
  while i < size && buf[i] == 0 { i += 1 } // zeros de alinhamento
  while out.count <= argc && i < size { out.append(next()) }
  return out
}

func inspect(_ pid: pid_t) -> Info? {
  guard let c = commandLine(pid) else { return nil }
  // instalado pelo npm: claude ou claude.exe; pelo instalador: ~/.local/share/claude/versions/2.x.y
  let named = c.prefix(2).contains { ["claude", "claude.exe"].contains(($0 as NSString).lastPathComponent) }
  let claude = named || c[0].contains("/claude/versions/")
  return Info(claude: claude, call: claude && c.contains("--voice-call-helper"))
}

final class ProcessTable {
  private var known: [pid_t: (info: Info, reads: Int)] = [:]
  var claudes: [pid_t: Info] { known.compactMapValues { $0.info.claude ? $0.info : nil } }

  func refresh() {
    let total = Int(proc_listallpids(nil, 0))
    guard total > 0 else { return }
    var pids = [pid_t](repeating: 0, count: total + 64)
    let n = Int(proc_listallpids(&pids, Int32(pids.count * MemoryLayout<pid_t>.size)))
    guard n > 0 else { return }
    let now = Set(pids.prefix(n).filter { $0 > 0 })
    known = known.filter { now.contains($0.key) }
    for pid in now {
      let old = known[pid]
      if let o = old, o.reads >= 3 { continue } // recem-criado ainda pode trocar de programa: le mais de uma vez
      known[pid] = (inspect(pid) ?? Info(), (old?.reads ?? 0) + 1)
    }
  }
}

func isGone(_ pid: pid_t) -> Bool { kill(pid, 0) != 0 && errno == ESRCH }

// ---------- Core Audio ----------

func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}

func readUInt32(_ id: AudioObjectID, _ selector: AudioObjectPropertySelector) -> UInt32? {
  var a = address(selector), v: UInt32 = 0, size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(id, &a, 0, nil, &size, &v) == noErr ? v : nil
}

struct AudioProcess { let object: AudioObjectID; let pid: pid_t; let playing: Bool }

func audioProcesses() -> [AudioProcess] {
  let system = AudioObjectID(kAudioObjectSystemObject)
  var a = address(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(system, &a, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &a, 0, nil, &size, &ids) == noErr else { return [] }
  return ids.prefix(Int(size) / MemoryLayout<AudioObjectID>.size).compactMap { id in
    guard let pid = readUInt32(id, kAudioProcessPropertyPID) else { return nil }
    return AudioProcess(object: id, pid: pid_t(bitPattern: pid), playing: readUInt32(id, kAudioProcessPropertyIsRunningOutput) == 1)
  }
}

struct Failure: Error { let text: String }

func check(_ status: OSStatus, _ what: String) throws {
  if status != noErr { throw Failure(text: "\(what) \(status)") }
}

let N = 2048

final class Capture {
  let objects: [AudioObjectID] // vazio = som do Mac inteiro
  private(set) var rate = 48000.0
  private var tap = AudioObjectID(kAudioObjectUnknown), device = AudioObjectID(kAudioObjectUnknown)
  private var proc: AudioDeviceIOProcID?
  private var ring = [Float](repeating: 0, count: N), pos = 0, lastData = 0.0
  private let lock = NSLock()
  private let queue = DispatchQueue(label: "jarvis.audio", qos: .userInteractive)

  init(objects: [AudioObjectID]) throws {
    self.objects = objects
    do { try open() } catch { close(); throw error }
  }

  private func open() throws {
    let d = objects.isEmpty ? CATapDescription(monoGlobalTapButExcludeProcesses: []) : CATapDescription(monoMixdownOfProcesses: objects)
    d.uuid = UUID()
    d.muteBehavior = .unmuted // o som continua saindo normalmente
    try check(AudioHardwareCreateProcessTap(d, &tap), "AudioHardwareCreateProcessTap")

    var format = AudioStreamBasicDescription(), a = address(kAudioTapPropertyFormat)
    var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    try check(AudioObjectGetPropertyData(tap, &a, 0, nil, &size, &format), "kAudioTapPropertyFormat")
    if format.mSampleRate > 0 { rate = format.mSampleRate }

    // So o tap, sem incluir a saida de som: assim o microfone de um fone nunca e aberto junto
    let description: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Jarvis",
      kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: d.uuid.uuidString, kAudioSubTapDriftCompensationKey: true] as [String: Any]],
    ]
    try check(AudioHardwareCreateAggregateDevice(description as CFDictionary, &device), "AudioHardwareCreateAggregateDevice")
    try check(AudioDeviceCreateIOProcIDWithBlock(&proc, device, queue) { [weak self] _, input, _, _, _ in self?.receive(input) }, "AudioDeviceCreateIOProcIDWithBlock")
    try check(AudioDeviceStart(device, proc), "AudioDeviceStart") // aqui o macOS pede a permissao, na primeira vez
  }

  private func receive(_ input: UnsafePointer<AudioBufferList>) {
    let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    guard let b = list.first, let data = b.mData else { return }
    let channels = max(1, Int(b.mNumberChannels)), frames = Int(b.mDataByteSize) / MemoryLayout<Float>.size / channels
    let samples = data.assumingMemoryBound(to: Float.self)
    lock.lock()
    for f in 0..<frames {
      var s: Float = 0
      for c in 0..<channels { s += samples[f * channels + c] }
      ring[pos] = s / Float(channels)
      pos = (pos + 1) % N
    }
    lastData = ProcessInfo.processInfo.systemUptime
    lock.unlock()
  }

  func snapshot() -> [Float] {
    lock.lock(); defer { lock.unlock() }
    if ProcessInfo.processInfo.systemUptime - lastData > 0.08 { return [Float](repeating: 0, count: N) }
    return Array(ring[pos...] + ring[..<pos])
  }

  func close() {
    if device != kAudioObjectUnknown {
      if let p = proc { AudioDeviceStop(device, p); AudioDeviceDestroyIOProcID(device, p); proc = nil }
      AudioHardwareDestroyAggregateDevice(device)
      device = AudioObjectID(kAudioObjectUnknown)
    }
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap); tap = AudioObjectID(kAudioObjectUnknown) }
  }
}

// ---------- Saida ----------

let outLock = NSLock()
func emit(_ s: String) {
  outLock.lock(); defer { outLock.unlock() }
  FileHandle.standardOutput.write((s + "\n").data(using: .utf8)!)
}
func number(_ v: Double, _ digits: Int) -> String { String(format: "%.\(digits)f", v) } // sempre com ponto decimal

func fft(_ re: inout [Double], _ im: inout [Double]) {
  let n = re.count
  var j = 0
  for i in 1..<n {
    var bit = n >> 1
    while j & bit != 0 { j ^= bit; bit >>= 1 }
    j ^= bit
    if i < j { re.swapAt(i, j); im.swapAt(i, j) }
  }
  var len = 2
  while len <= n {
    let half = len / 2, angle = -2 * Double.pi / Double(len)
    for k in 0..<half {
      let wr = cos(angle * Double(k)), wi = sin(angle * Double(k))
      var u = k
      while u < n {
        let v = u + half
        let xr = re[v] * wr - im[v] * wi, xi = re[v] * wi + im[v] * wr
        re[v] = re[u] - xr; im[v] = im[u] - xi
        re[u] += xr; im[u] += xi
        u += len
      }
    }
    len <<= 1
  }
}

let hann = (0..<N).map { 0.5 - 0.5 * cos(2 * Double.pi * Double($0) / Double(N - 1)) }

func frameLine(_ mix: [Float], _ rate: Double) -> String { // mesmas contas do ClaudeAudio.cs
  let m = max(1, min(N, Int(rate * 0.0213))) // volume: so os ultimos ~21 ms, para reagir rapido
  var sum = 0.0
  for v in mix.suffix(m) { sum += Double(v) * Double(v) }
  var re = (0..<N).map { Double(mix[$0]) * hann[$0] }, im = [Double](repeating: 0, count: N)
  fft(&re, &im)
  let bands = 32, ratio = 9000.0 / 80
  let values = (0..<bands).map { b -> String in // faixas em escala logaritmica, de 80 Hz a 9 kHz
    let f0 = 80 * pow(ratio, Double(b) / Double(bands)), f1 = 80 * pow(ratio, Double(b + 1) / Double(bands))
    let k0 = max(1, Int(f0 * Double(N) / rate)), k1 = min(N / 2, max(k0 + 1, Int(f1 * Double(N) / rate)))
    var peak = 0.0
    if k0 < k1 { for k in k0..<k1 { peak = max(peak, (re[k] * re[k] + im[k] * im[k]).squareRoot() * 4 / Double(N)) } }
    let v = peak < 1e-6 ? 0 : (20 * log10(peak) + 70) / 55 // -70..-15 dB vira 0..1
    return number(max(0, min(1, v)), 3)
  }
  return "{\"rms\":\(number((sum / Double(m)).squareRoot(), 5)),\"bands\":[\(values.joined(separator: ","))]}"
}

// Para arrastar o Jarvis: avisa so quando o Command ou o botao principal do mouse muda. Nenhuma outra tecla e lida.
// O campo se chama "ctrl" porque e o mesmo aviso que o main.js recebe no Windows.
func watchMouse() {
  var last = -1
  while true {
    let key = CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand)
    let down = CGEventSource.buttonState(.combinedSessionState, button: .left)
    let now = (key ? 1 : 0) + (down ? 2 : 0)
    if now != last { last = now; emit("{\"ctrl\":\(key),\"down\":\(down)}") }
    usleep(15000)
  }
}

// ---------- Comandos ----------

func list() {
  let table = ProcessTable()
  table.refresh()
  print("Claude Code:")
  for (pid, i) in table.claudes.sorted(by: { $0.key < $1.key }) { print("  \(pid)\t\(i.call ? "chamada de voz" : "sessao")") }
  print("Som:")
  for p in audioProcesses() { print("  \(p.pid)\t\(p.playing ? "tocando" : "parado")\t\(commandLine(p.pid)?.first ?? "?")") }
}

func watch(system: Bool, mouse: Bool) {
  // Encerra junto com o app: a entrada padrao fecha quando o processo pai termina.
  Thread.detachNewThread { while readLine() != nil {}; exit(0) }
  if mouse { Thread.detachNewThread { watchMouse() } }

  let table = ProcessTable()
  var calls = Set<pid_t>() // chamadas em andamento: quando o processo termina, a chamada acabou
  var capture: Capture?
  var nextScan = 0.0, retryAt = 0.0
  while true {
    let now = ProcessInfo.processInfo.systemUptime
    if now >= nextScan {
      nextScan = now + 0.4
      table.refresh()
      let claudes = table.claudes
      let sources = audioProcesses().filter { claudes[$0.pid] != nil && ($0.playing || claudes[$0.pid]!.call) }
      for (pid, i) in claudes where i.call { calls.insert(pid) }
      for s in sources where s.playing { calls.insert(s.pid) }
      for pid in calls where isGone(pid) {
        calls.remove(pid)
        emit("{\"ended\":\(pid),\"left\":\(calls.count)}")
      }
      let want = system ? [] : sources.map { $0.object }.sorted()
      let active = system || !want.isEmpty
      if let c = capture, !active || c.objects != want { c.close(); capture = nil; emit("{\"release\":true}") }
      if capture == nil && active && now >= retryAt {
        do { capture = try Capture(objects: want); emit("{\"capture\":\"\(system ? "tudo" : sources.map { String($0.pid) }.joined(separator: " "))\"}") }
        catch { retryAt = now + 3; emit("{\"error\":\"\((error as? Failure)?.text ?? "captura")\"}") }
      }
    }
    guard let c = capture else { usleep(100_000); continue }
    emit(frameLine(c.snapshot(), c.rate))
    usleep(15000)
  }
}

func executable() -> URL { Bundle.main.executableURL!.resolvingSymlinksInPath() }

func start() { // solta o vigia em uma sessao propria, sem herdar a saida de quem chamou
  var actions: posix_spawn_file_actions_t?, attributes: posix_spawnattr_t?
  posix_spawn_file_actions_init(&actions)
  for fd in Int32(0)...2 { posix_spawn_file_actions_addopen(&actions, fd, "/dev/null", O_RDWR, 0) }
  posix_spawnattr_init(&attributes)
  posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID | POSIX_SPAWN_CLOEXEC_DEFAULT))
  let path = executable().path
  var argv: [UnsafeMutablePointer<CChar>?] = [strdup(path), strdup("vigia"), nil]
  var pid: pid_t = 0
  exit(posix_spawn(&pid, path, &actions, &attributes, &argv, environ) == 0 ? 0 : 1)
}

func openJarvis() {
  let root = executable().deletingLastPathComponent().deletingLastPathComponent().path
  let p = Process()
  p.executableURL = URL(fileURLWithPath: "/usr/bin/open") // pelo "open", a permissao de som fica com o Electron, nao com o Terminal
  p.arguments = ["-n", "-g", "-a", root + "/node_modules/electron/dist/Electron.app", "--args", root, "--auto"]
  do { try p.run(); p.waitUntilExit() } catch {} // sem o Electron na pasta nao ha o que abrir
}

func vigia() { // existe um so por vez, e se encerra 1 minuto depois que nao ha mais nenhum Claude Code
  let lockFile = open(NSTemporaryDirectory() + "jarvis-vigia.lock", O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
  guard lockFile >= 0, flock(lockFile, LOCK_EX | LOCK_NB) == 0 else { return }
  let table = ProcessTable()
  var seen = Set<pid_t>(), idle = 0 // conta voltas, nao usa o relogio, que salta quando o Mac dorme
  while idle < 60 {
    table.refresh()
    let claudes = table.claudes, calls = Set(claudes.filter { $0.value.call }.keys)
    idle = claudes.isEmpty ? idle + 1 : 0
    if !calls.subtracting(seen).isEmpty { openJarvis() } // uma vez por chamada: se o usuario fechar o Jarvis, ele nao volta
    seen = calls
    sleep(1)
  }
}

let args = CommandLine.arguments.dropFirst()
switch args.first ?? "list" {
case "list": list()
case "watch": watch(system: args.contains("--system"), mouse: args.contains("--mouse"))
case "start": start()
case "vigia": vigia()
default: print("Use: JarvisMac list | watch [--system] [--mouse] | start"); exit(1)
}
