using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Xml;

namespace Riva
{
    static class Native
    {
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flag);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint PrivateExtractIconsW(string file, int index, int cx, int cy, IntPtr[] icons, IntPtr ids, uint n, uint flags);
        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);

        // Aynı yapı, 32 bitte boşluksuz dizilir
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FileOp64 { public IntPtr Owner; public uint Func; public string From, To; public ushort Flags; public int Aborted; public IntPtr Map; public string Title; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 1)] struct FileOp32 { public IntPtr Owner; public uint Func; public string From, To; public ushort Flags; public int Aborted; public IntPtr Map; public string Title; }
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHFileOperationW")] static extern int Shell64(ref FileOp64 op);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHFileOperationW")] static extern int Shell32(ref FileOp32 op);

        /// <summary>Dosyayı Geri Dönüşüm Kutusu'na taşır. Kutuya sığmıyorsa Windows kalıcı silmeden önce sorar.</summary>
        public static void Recycle(IntPtr owner, string path)
        {
            const ushort flags = 0x40 | 0x10 | 0x4000;   // geri alınabilir, onaysız, kalıcı silinecekse uyar
            int r;
            if (IntPtr.Size == 8) { var o = new FileOp64 { Owner = owner, Func = 3, From = path + "\0\0", Flags = flags }; r = Shell64(ref o); }
            else { var o = new FileOp32 { Owner = owner, Func = 3, From = path + "\0\0", Flags = flags }; r = Shell32(ref o); }
            if (r != 0) Engine.WriteFile("Geri Dönüşüm Kutusu: kod " + r + ", " + path);
        }

        public static void TitleBar(IntPtr h, bool dark)
        {
            try
            {
                int on = dark ? 1 : 0, color = dark ? 0x18150D : 0xF3F5F0;   // BGR, sayfa zeminiyle aynı
                DwmSetWindowAttribute(h, 20, ref on, 4);
                DwmSetWindowAttribute(h, 35, ref color, 4);   // Windows 11; eskilerde yok sayılır
            }
            catch { }
        }

        /// <summary>"" = kendi penceremiz, "?" = okunamadı.</summary>
        public static string ExeUnderCursor(IntPtr self)
        {
            if (!GetCursorPos(out var p)) return "?";
            var h = GetAncestor(WindowFromPoint(p), 2);
            if (h == IntPtr.Zero || h == self) return "";
            GetWindowThreadProcessId(h, out var pid);
            try { using (var proc = Process.GetProcessById((int)pid)) return proc.MainModule.FileName; } catch { return "?"; }
        }

        /// <summary>Simgeyi PNG veri adresi olarak verir. spec: "yol,sıra" ya da "appx:klasör".</summary>
        public static string IconUri(string spec)
        {
            try
            {
                if (spec.StartsWith("appx:", StringComparison.Ordinal)) return AppxLogo(spec.Substring(5));
                spec = Environment.ExpandEnvironmentVariables(spec).Trim();
                int index = 0, comma = spec.LastIndexOf(',');
                if (comma > 2 && int.TryParse(spec.Substring(comma + 1).Trim(), out index)) spec = spec.Substring(0, comma);
                spec = spec.Trim().Trim('"');
                if (spec.Length < 4 || spec[1] != ':' || !File.Exists(spec)) return "";   // ağ yollarına bağlanma
                var h = new IntPtr[1];
                if (PrivateExtractIconsW(spec, index, 48, 48, h, IntPtr.Zero, 1, 0) == 0 || h[0] == IntPtr.Zero) return "";
                try
                {
                    using (var icon = Icon.FromHandle(h[0])) using (var bmp = icon.ToBitmap()) using (var m = new MemoryStream())
                    { bmp.Save(m, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(m.ToArray()); }
                }
                finally { DestroyIcon(h[0]); }
            }
            catch { return ""; }
        }

        static string AppxLogo(string dir)
        {
            var doc = new XmlDocument { XmlResolver = null };
            doc.Load(Path.Combine(dir, "AppxManifest.xml"));
            var logo = doc.SelectSingleNode("//*[local-name()='VisualElements']/@Square44x44Logo")?.Value ?? doc.SelectSingleNode("//*[local-name()='Logo']")?.InnerText;
            if (string.IsNullOrEmpty(logo) || logo.Contains("..")) return "";
            var path = Path.Combine(dir, logo);
            // Gerçek dosya adı ölçek eki taşır: Logo.scale-200.png
            var file = new DirectoryInfo(Path.GetDirectoryName(path)).GetFiles(Path.GetFileNameWithoutExtension(path) + "*.png")
                .Where(f => f.Length < 60000 && f.Name.IndexOf("contrast", StringComparison.OrdinalIgnoreCase) < 0).OrderByDescending(f => f.Length).FirstOrDefault();
            return file == null ? "" : "data:image/png;base64," + Convert.ToBase64String(File.ReadAllBytes(file.FullName));
        }
    }
}
