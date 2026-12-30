using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Management.Automation;
using System.Windows.Forms;

namespace Riva
{
    /// <summary>
    /// Dört haftada bir, uzun süredir açılmayan programları haber verir.
    /// Zamanlanmış görev yönetici izniyle çalışır; bu yüzden kullanıcının indirdiği exe'yi değil,
    /// yalnızca yöneticinin yazabildiği klasördeki kopyayı açar. Yoksa exe'yi değiştiren biri yönetici olurdu.
    /// </summary>
    static class Reminder
    {
        static readonly string Dir = Path.Combine(Engine.Dir, "Hatirlatici");
        static readonly string Copy = Path.Combine(Dir, "RivaUninstaller.exe"), Origin = Path.Combine(Dir, "yol.txt");
        public static bool On { get { return File.Exists(Copy); } }

        public static async System.Threading.Tasks.Task<bool> Set(bool on)
        {
            if (on) { Directory.CreateDirectory(Dir); File.Copy(Program.Exe, Copy, true); File.WriteAllText(Origin, Program.Exe); }
            var ok = (await Engine.Run("Set-Reminder", false, new Dictionary<string, object> { { "Enabled", on }, { "Exe", Copy } })).Any(x => x.BaseObject is bool b && b);
            if (!on || !ok) Delete();
            return ok ? on : On;
        }

        static void Delete() { foreach (var f in new[] { Copy, Origin }) try { File.Delete(f); } catch (Exception ex) { Engine.WriteFile("Hatırlatma: " + ex.Message); } }

        /// <summary>Riva güncellendiyse ya da taşındıysa kopyayı yeniler.</summary>
        public static void Refresh()
        {
            try
            {
                if (!On || Program.Exe.Equals(Copy, StringComparison.OrdinalIgnoreCase)) return;
                if (FileVersionInfo.GetVersionInfo(Copy).FileVersion != FileVersionInfo.GetVersionInfo(Program.Exe).FileVersion) File.Copy(Program.Exe, Copy, true);
                File.WriteAllText(Origin, Program.Exe);
            }
            catch (Exception ex) { Engine.WriteFile("Hatırlatma: " + ex.Message); }
        }

        /// <summary>Zamanlanmış görevden çağrılır: sayar, bildirim gösterir, kapanır.</summary>
        public static void Run()
        {
            var home = File.Exists(Origin) ? File.ReadAllText(Origin).Trim() : "";
            if (!File.Exists(home))
            {
                Engine.WriteFile("Hatırlatma: Riva artık yerinde değil, görev kaldırılıyor");
                Engine.Run("Set-Reminder", false, new Dictionary<string, object> { { "Enabled", false }, { "Exe", Copy } }).Wait();
                return;
            }
            var programs = Engine.Run("Get-Programs", true).Result.Select(p => Convert.ToString(p.Properties["Location"]?.Value)).ToList();
            var items = Enumerable.Range(0, programs.Count).Where(i => programs[i] != "").ToDictionary(i => i.ToString(), i => programs[i]);
            var limit = DateTime.UtcNow.AddDays(-90); int n = 0; long bytes = 0;
            foreach (Dictionary<string, object> x in Inspector.Run(items, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Prefetch"), TimeSpan.FromMinutes(3)).Values)
                if (DateTime.TryParse((string)x["last"], null, System.Globalization.DateTimeStyles.AdjustToUniversal, out var last) && last < limit) { n++; bytes += (long)x["bytes"]; }
            Engine.WriteFile("Hatırlatma: " + n + " program 3 aydır açılmamış");
            if (n == 0) return;
            var gb = (bytes / 1073741824.0).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture); if (!Program.English) gb = gb.Replace('.', ',');
            using (var icon = new NotifyIcon { Icon = new Icon(new MemoryStream(Program.Resource("riva.ico"))), Text = "Riva Uninstaller", Visible = true })
            {
                var end = new Timer { Interval = 60000 };
                EventHandler open = (s, e) => { Process.Start(new ProcessStartInfo("explorer.exe", "\"" + home + "\"") { UseShellExecute = false }); Application.ExitThread(); };
                end.Tick += (s, e) => Application.ExitThread(); icon.BalloonTipClicked += open; icon.Click += open;
                icon.ShowBalloonTip(20000, Program.T(n + " programı 3 aydır açmadın", n == 1 ? "1 program unused for 3 months" : n + " programs unused for 3 months"), Program.T("Kaldırırsan yaklaşık " + gb + " GB açılır. Bakmak için tıkla.", "Removing them frees about " + gb + " GB. Click to take a look."), ToolTipIcon.None);
                end.Start(); Application.Run(); end.Dispose();
            }
        }
    }
}
