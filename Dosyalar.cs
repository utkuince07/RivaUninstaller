using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;

namespace Riva
{
    /// <summary>Diskteki en büyük dosyaları bulur. Silinebilecek olanlar yalnızca son taramada bulunan kişisel dosyalardır.</summary>
    static class BigFiles
    {
        const int Top = 300;
        const FileAttributes NotHere = FileAttributes.Offline | (FileAttributes)0x400000 | (FileAttributes)0x40000;   // yalnızca bulutta duran dosyalar yer kaplamaz
        static readonly string Win = Environment.GetFolderPath(Environment.SpecialFolder.Windows), SystemDrive = Path.GetPathRoot(Environment.SystemDirectory);
        static HashSet<string> found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        static bool Inside(string path, string dir) { return !string.IsNullOrEmpty(dir) && path.StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase); }

        /// <summary>Program ve sistem dosyaları tek tek silinmez; onlar programla birlikte kaldırılır.</summary>
        public static bool Personal(string path)
        {
            if (path.IndexOf("\\AppData\\", StringComparison.OrdinalIgnoreCase) >= 0) return false;
            foreach (var d in new[] { Win, Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramW6432"), Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData) })
                if (Inside(path, d)) return false;
            return !string.Equals(Path.GetDirectoryName(path), SystemDrive, StringComparison.OrdinalIgnoreCase);
        }

        public static object Scan(long min, IEnumerable<string> roots, Action<long> progress)
        {
            var best = new SortedSet<KeyValuePair<long, FileInfo>>(Comparer<KeyValuePair<long, FileInfo>>.Create((a, b) => a.Key != b.Key ? a.Key.CompareTo(b.Key) : string.CompareOrdinal(a.Value.FullName, b.Value.FullName)));
            long seen = 0; var clock = Stopwatch.StartNew(); long told = 0; bool full = true;
            var stack = new Stack<DirectoryInfo>(roots.Select(r => new DirectoryInfo(r)));
            while (stack.Count > 0)
            {
                if (clock.Elapsed > TimeSpan.FromMinutes(5)) { full = false; break; }
                var dir = stack.Pop();
                try
                {
                    foreach (var f in dir.EnumerateFileSystemInfos())
                    {
                        if (f is DirectoryInfo d)
                        {
                            if ((d.Attributes & FileAttributes.ReparsePoint) == 0 && !Skip(d)) stack.Push(d);
                            continue;
                        }
                        seen++;
                        var fi = (FileInfo)f;
                        if (fi.Length < min || (fi.Attributes & (NotHere | FileAttributes.System)) != 0) continue;
                        best.Add(new KeyValuePair<long, FileInfo>(fi.Length, fi));
                        if (best.Count > Top) best.Remove(best.Min);
                    }
                }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is System.Security.SecurityException) { /* okunamayan klasör atlanır */ }
                if (clock.ElapsedMilliseconds - told > 400) { told = clock.ElapsedMilliseconds; progress(seen); }
            }
            var list = best.Reverse().ToList();
            found = new HashSet<string>(list.Select(x => x.Value.FullName), StringComparer.OrdinalIgnoreCase);
            return new Dictionary<string, object> { { "seen", seen }, { "full", full }, { "files", list.Select(x => new Dictionary<string, object> {
                { "path", x.Value.FullName }, { "bytes", x.Key }, { "date", x.Value.LastWriteTimeUtc.ToString("yyyy-MM-ddTHH:mm:ssZ") }, { "own", Personal(x.Value.FullName) } }).ToList() } };
        }

        static bool Skip(DirectoryInfo d)
        {
            if (string.Equals(d.FullName, Win, StringComparison.OrdinalIgnoreCase) || string.Equals(d.FullName, Engine.Dir, StringComparison.OrdinalIgnoreCase)) return true;
            return d.Parent != null && d.Parent.Parent == null && (d.Name.StartsWith("$", StringComparison.Ordinal) || d.Name == "System Volume Information" || d.Name == "RivaKarantina" || d.Name == "Recovery");
        }

        public static IEnumerable<string> Drives() { return DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Select(d => d.RootDirectory.FullName); }

        public static bool Known(string path) { return found.Contains(path) && File.Exists(path); }
        public static bool CanDelete(string path) { return Known(path) && Personal(path); }
    }
}
