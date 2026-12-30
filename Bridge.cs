using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management.Automation;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Riva
{
    interface IShell { void Theme(bool dark); string Browse(); string Hunt(); void Send(object message); void Quit(); string PickSetup(); void Recycle(string path); void Reload(); }

    /// <summary>Arayüzden gelen istekleri karşılar. İstek: {id, cmd, args}. Yanıt: {id, ok, data|error}.</summary>
    sealed class Bridge
    {
        // Arayüz yalnızca bu motor komutlarını çağırabilir
        static readonly HashSet<string> Reads = new HashSet<string> { "Get-Programs", "Get-Catalog", "Test-CatalogInstalled", "Test-OtherBrowser", "Find-Leftovers", "Test-StillInstalled", "Get-Autoruns", "Find-Junk", "Get-Quarantine", "Get-InstallTraces" };
        static readonly HashSet<string> Writes = new HashSet<string> { "New-SafetyPoint", "Invoke-ProgramUninstall", "Remove-Leftovers", "Invoke-CatalogRemoval", "Undo-Blocks", "Set-Autorun", "Clear-Junk", "Restore-Quarantine", "Clear-Quarantine", "Start-InstallTrace", "Complete-InstallTrace", "Remove-InstallTrace" };
        public static readonly string SettingsFile = Path.Combine(Engine.Dir, "ayarlar.json");
        readonly IShell shell;
        int writing;
        volatile bool updating;
        List<Updater.Release> releases = new List<Updater.Release>();
        public bool Working { get { return writing > 0; } }
        public Bridge(IShell shell) { this.shell = shell; }

        static JavaScriptSerializer Serializer() { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue }; }
        public static string Json(object o) { return Serializer().Serialize(o); }

        public async Task<string> Handle(string json)
        {
            object id = null;
            try
            {
                var m = (Dictionary<string, object>)Serializer().DeserializeObject(json);
                id = m["id"];
                var args = m.TryGetValue("args", out var a) && a is Dictionary<string, object> d ? d : new Dictionary<string, object>();
                var data = await Run((string)m["cmd"], args);
                return Json(new Dictionary<string, object> { { "id", id }, { "ok", true }, { "data", data } });
            }
            catch (Exception ex)
            {
                Engine.WriteFile(ex.ToString());
                return Json(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", ex.Message } });
            }
        }

        async Task<object> Run(string cmd, Dictionary<string, object> args)
        {
            string S(string n) { return args.TryGetValue(n, out var v) ? v as string ?? "" : ""; }
            switch (cmd)
            {
                case "engine":
                    var fn = S("fn");
                    bool write = Writes.Contains(fn);
                    if (!write && !Reads.Contains(fn)) throw new InvalidOperationException("Bilinmeyen komut: " + fn);
                    // Yalnızca açıkça "test: false" gelirse gerçek işlem yapılır
                    bool test = !write || !(args.TryGetValue("test", out var t) && t is bool b && !b);
                    var p = new Hashtable();
                    if (args.TryGetValue("params", out var raw) && raw is Dictionary<string, object> dict) foreach (var kv in dict) p[kv.Key] = ToPS(kv.Value);
                    if (write && !test) { if (updating) throw new InvalidOperationException("Güncelleme sürüyor. Bitince yeniden dene."); writing++; }
                    try { return (await Engine.Run(fn, test, p)).Select(FromPS).ToList(); }
                    finally { if (write && !test) writing--; }
                case "icons":
                    var specs = ((object[])args["specs"]).OfType<string>().Distinct().ToList();
                    return await Task.Run(() => specs.ToDictionary(x => x, Native.IconUri));
                case "inspect":
                    var items = ((object[])args["items"]).Cast<Dictionary<string, object>>().ToDictionary(x => Convert.ToString(x["id"]), x => Convert.ToString(x["path"]));
                    return await Task.Run(() => Inspector.Run(items, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Prefetch"), TimeSpan.FromSeconds(60)));
                case "disk":
                    var drive = new DriveInfo(Path.GetPathRoot(Environment.SystemDirectory));
                    return new Dictionary<string, object> { { "name", drive.Name.TrimEnd('\\') }, { "total", drive.TotalSize }, { "free", drive.TotalFreeSpace } };
                case "updates":
                    releases = await Task.Run(() => Updater.Fetch());
                    return new Dictionary<string, object> { { "releases", releases.Select(r => new Dictionary<string, object> { { "version", r.Version.ToString(3) }, { "date", r.Date }, { "size", r.Size }, { "notes", r.Notes }, { "notesEn", r.NotesEn }, { "newer", r.Version > Updater.Current } }).ToList() } };
                case "about": return new Dictionary<string, object> { { "version", Updater.Current.ToString(3) }, { "from", Program.UpdatedFrom }, { "winget", Updater.Winget } };
                case "update":
                    // Yalnızca denetlenmiş listedeki en yeni sürüm kurulur; eskiye dönülmez
                    var next = releases.FirstOrDefault();
                    if (next == null || next.Version <= Updater.Current) throw new InvalidOperationException("Kurulacak yeni sürüm yok");
                    if (Updater.Winget) throw new InvalidOperationException("Riva winget ile kurulmuş. Güncellemek için: winget upgrade utkuince07.RivaUninstaller");
                    if (updating || writing > 0) throw new InvalidOperationException("Önce süren işlemin bitmesini bekle");
                    updating = true;
                    try
                    {
                        int last = -1;
                        await Task.Run(() => Updater.Install(next, Program.Exe, p => { int now = (int)(p * 100); if (now != last) shell.Send(new Dictionary<string, object> { { "progress", last = now } }); }));
                    }
                    catch { updating = false; throw; }
                    shell.Quit(); return true;
                case "site": Process.Start(new ProcessStartInfo("explorer.exe", "\"https://rivauninstaller.vercel.app/\"") { UseShellExecute = false }); return true;
                case "pickSetup": return shell.PickSetup();
                case "bigFiles":
                    return await Task.Run(() => BigFiles.Scan(100L << 20, BigFiles.Drives(), n => shell.Send(new Dictionary<string, object> { { "scan", n } })));
                case "bigShow":
                    if (!BigFiles.Known(S("path"))) return false;
                    Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + S("path") + "\"") { UseShellExecute = false }); return true;
                case "bigDelete":
                    if (!BigFiles.CanDelete(S("path"))) throw new InvalidOperationException("Bu dosya buradan silinemez");
                    shell.Recycle(S("path")); return !File.Exists(S("path"));
                case "remind": return args.TryGetValue("on", out var rm) && rm is bool on ? await Reminder.Set(on) : Reminder.On;
                case "reload": shell.Reload(); return true;
                case "hunt": return shell.Hunt();
                case "browse": return shell.Browse();
                case "exists": return Directory.Exists(S("path"));
                case "open":
                    if (!Directory.Exists(S("path"))) return false;
                    Explore(S("path")); return true;
                case "openData": Explore(Engine.Dir); return true;
                case "restoreUi": Process.Start(Path.Combine(Environment.SystemDirectory, "rstrui.exe")); return true;
                case "theme": shell.Theme(args.TryGetValue("dark", out var dk) && dk is bool x1 && x1); return true;
                case "load": return File.Exists(SettingsFile) ? File.ReadAllText(SettingsFile) : "";
                case "save": File.WriteAllText(SettingsFile, S("text")); return true;
                default: throw new InvalidOperationException("Bilinmeyen istek: " + cmd);
            }
        }

        static void Explore(string dir) { Process.Start(new ProcessStartInfo("explorer.exe", "\"" + dir.Replace("\"", "") + "\"") { UseShellExecute = false }); }

        static object ToPS(object v)
        {
            if (v is Dictionary<string, object> d)
            {
                var o = new PSObject();
                foreach (var kv in d) o.Properties.Add(new PSNoteProperty(kv.Key, ToPS(kv.Value)));
                return o;
            }
            return v is object[] a ? a.Select(ToPS).ToArray() : v;
        }

        static object FromPS(object v)
        {
            if (v is PSObject o)
            {
                if (!(o.BaseObject is PSCustomObject)) return FromPS(o.BaseObject);
                var d = new Dictionary<string, object>();
                foreach (var p in o.Properties) d[p.Name] = FromPS(p.Value);
                return d;
            }
            if (v == null || v is string || v is bool || v is int || v is long || v is double) return v;
            if (v is IEnumerable e) return e.Cast<object>().Select(FromPS).ToList();
            return v.ToString();
        }
    }

    /// <summary>Klasör boyutunu ölçer ve Windows'un Prefetch kayıtlarından son kullanım tarihini tahmin eder.</summary>
    static class Inspector
    {
        static readonly Regex Generic = new Regex("^(unins|uninst|setup|install|update|crash|helper|report|launcher\\.|elevat|vc_?redist|notification)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static Dictionary<string, object> Run(Dictionary<string, string> items, string prefetch, TimeSpan limit)
        {
            var runs = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            try
            {
                foreach (var f in new DirectoryInfo(prefetch).GetFiles("*.pf"))
                {
                    int dash = f.Name.LastIndexOf('-');   // PROGRAM.EXE-1A2B3C4D.pf
                    if (dash < 1) continue;
                    var n = f.Name.Substring(0, dash);
                    if (!runs.TryGetValue(n, out var old) || f.LastWriteTimeUtc > old) runs[n] = f.LastWriteTimeUtc;
                }
            }
            catch { }
            var clock = Stopwatch.StartNew();
            var bytes = new Dictionary<string, long>(); var exes = new Dictionary<string, HashSet<string>>();
            foreach (var i in items)
            {
                if (clock.Elapsed > limit) break;
                var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (Measure(i.Value, set, clock, limit, out var size)) { bytes[i.Key] = size; exes[i.Key] = set; }
            }
            // Aynı adlı exe birden çok programda varsa kime ait olduğu bilinemez
            var owners = exes.Values.SelectMany(x => x).GroupBy(x => x, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.Count(), StringComparer.OrdinalIgnoreCase);
            var result = new Dictionary<string, object>();
            foreach (var b in bytes)
            {
                DateTime last = DateTime.MinValue;
                foreach (var e in exes[b.Key]) if (owners[e] == 1 && runs.TryGetValue(Cut(e), out var r) && r > last) last = r;
                result[b.Key] = new Dictionary<string, object> { { "bytes", b.Value }, { "last", last == DateTime.MinValue ? "" : last.ToString("yyyy-MM-ddTHH:mm:ssZ") } };
            }
            return result;
        }

        static string Cut(string exe) { return exe.Length > 29 ? exe.Substring(0, 29) : exe; }   // Prefetch adı 29 harfte keser

        static bool Measure(string root, HashSet<string> exes, Stopwatch clock, TimeSpan limit, out long size)
        {
            size = 0;
            if (string.IsNullOrEmpty(root) || root.Split('\\', '/').Length < 3 || !Directory.Exists(root)) return false;
            if (root.StartsWith(Environment.GetFolderPath(Environment.SpecialFolder.Windows) + "\\", StringComparison.OrdinalIgnoreCase) && root.IndexOf("SystemApps", StringComparison.OrdinalIgnoreCase) < 0) return false;
            var stack = new Stack<KeyValuePair<DirectoryInfo, int>>();
            stack.Push(new KeyValuePair<DirectoryInfo, int>(new DirectoryInfo(root), 0));
            while (stack.Count > 0)
            {
                if (clock.Elapsed > limit) return false;   // yarım ölçüm gösterme
                var cur = stack.Pop();
                try
                {
                    foreach (var f in cur.Key.EnumerateFileSystemInfos())
                    {
                        if ((f.Attributes & FileAttributes.ReparsePoint) != 0 && f is DirectoryInfo) continue;
                        if (f is DirectoryInfo d) stack.Push(new KeyValuePair<DirectoryInfo, int>(d, cur.Value + 1));
                        else if (f is FileInfo fi)
                        {
                            size += fi.Length;
                            if (cur.Value <= 3 && f.Extension.Equals(".exe", StringComparison.OrdinalIgnoreCase) && !Generic.IsMatch(f.Name)) exes.Add(f.Name);
                        }
                    }
                }
                catch { }
            }
            return true;
        }
    }
}
