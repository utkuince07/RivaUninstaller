using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Riva
{
    /// <summary>Gömülü arayüzü gösteren pencere. Bütün işler Bridge üzerinden yapılır.</summary>
    sealed class MainForm : Form
    {
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly Bridge bridge;
        readonly Timer timer = new Timer { Interval = 120 };

        public MainForm()
        {
            Text = "Riva Uninstaller " + typeof(MainForm).Assembly.GetName().Version.ToString(3);
            Icon = new Icon(new MemoryStream(Program.Resource("riva.ico")));
            StartPosition = FormStartPosition.Manual;
            BackColor = web.DefaultBackgroundColor = Color.FromArgb(0x0D, 0x15, 0x18);
            float k; using (var g = CreateGraphics()) k = g.DpiX / 96f;
            var area = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min((int)(1320 * k), area.Width), Math.Min((int)(860 * k), area.Height));
            MinimumSize = new Size(Math.Min((int)(980 * k), area.Width), Math.Min((int)(620 * k), area.Height));
            // CreateGraphics pencereyi erken oluşturduğu için otomatik ortalama eski boyuta göre yapılırdı
            Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + (area.Height - Height) / 2);
            Controls.Add(web);
            bridge = new Bridge(new Shell(this));
            timer.Tick += (s, e) => FlushLog();
            Load += async (s, e) => { try { await Init(); } catch (Exception ex) { Program.Fail(ex); Close(); } };
            FormClosing += (s, e) =>
            {
                if (bridge.Working && MessageBox.Show(this, Program.T("İşlem sürüyor. Yarıda kesmek sorun çıkarabilir. Yine de kapatılsın mı?", "Riva is still working. Stopping halfway can cause problems. Close anyway?"), Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) e.Cancel = true;
            };
        }

        async Task Init()
        {
            Native.TitleBar(Handle, true);
            // Yerel yükleyici, yalnızca yöneticinin yazabildiği klasöre her açılışta yeniden yazılır
            var arch = Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") == "ARM64" ? "arm64" : Environment.Is64BitProcess ? "x64" : "x86";
            var dir = Path.Combine(Engine.Dir, "Bilesen-" + arch);
            Directory.CreateDirectory(dir);
            var dll = Path.Combine(dir, "WebView2Loader.dll");
            try { File.Delete(dll); File.WriteAllBytes(dll, Program.Resource("loader-" + arch)); }
            catch (Exception ex) when ((ex is IOException || ex is UnauthorizedAccessException) && File.Exists(dll)) { /* ikinci kopya açık, dosya kullanımda */ }
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
            try
            {
                CoreWebView2EnvironmentOptions opt = null;
#if ARAYUZ_TESTI
                opt = new CoreWebView2EnvironmentOptions("--remote-debugging-port=9222");   // yalnızca derleme makinesindeki deneme; yayımlanan exe'de yoktur
#endif
                var env = await CoreWebView2Environment.CreateAsync(null, BrowserData(), opt);
                await web.EnsureCoreWebView2Async(env);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                MessageBox.Show(this, Program.T("Bu program Microsoft WebView2 bileşenini kullanır ama bilgisayarında bulunamadı.\n\nMicrosoft'un sitesinden \"WebView2 Runtime\" kurup programı yeniden aç.", "This program uses Microsoft WebView2, which was not found on your computer.\n\nInstall \"WebView2 Runtime\" from Microsoft's website and open the program again."), Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
                Close(); return;
            }
            var c = web.CoreWebView2; var set = c.Settings;
            set.AreDevToolsEnabled = set.AreDefaultContextMenusEnabled = set.AreBrowserAcceleratorKeysEnabled = false;
            set.IsStatusBarEnabled = set.IsZoomControlEnabled = set.AreHostObjectsAllowed = set.IsPasswordAutosaveEnabled = set.IsGeneralAutofillEnabled = false;
                        c.NavigationStarting += (s, e) => { if (loaded) e.Cancel = true; loaded = true; };   // yalnızca gömülü sayfa
            c.NewWindowRequested += (s, e) => e.Handled = true;
            c.ProcessFailed += (s, e) => Engine.WriteFile("WebView2 hatası: " + e.ProcessFailedKind);
            c.WebMessageReceived += async (s, e) =>
            {
                var answer = await bridge.Handle(e.WebMessageAsJson);
                if (!IsDisposed && web.CoreWebView2 != null) { FlushLog(); web.CoreWebView2.PostWebMessageAsJson(answer); }
            };
            ShowPage();
            timer.Start();
#if GUNCELLEME_TESTI
            // Derleme makinesindeki uçtan uca deneme: eski sürüm gibi açılır, GitHub'daki son sürüme kendini günceller
            foreach (var cmd in new[] { "updates", "update" }) Engine.WriteFile(cmd + ": " + await bridge.Handle("{\"id\":0,\"cmd\":\"" + cmd + "\"}"));
#endif
        }

        bool loaded;
        /// <summary>Arayüzü seçili dilde açar; dil değişince yeniden çağrılır.</summary>
        void ShowPage()
        {
            loaded = false;
            var html = Encoding.UTF8.GetString(Program.Resource("ui.html"));
            web.CoreWebView2.NavigateToString(Program.English ? html.Replace("<html lang=\"tr\"", "<html lang=\"en\"") : html);
        }

        /// <summary>
        /// WebView2 tarayıcı işlemi yönetici izni olmadan çalışabilir; bu yüzden verisi yalnızca yöneticilere açık
        /// ProgramData klasöründe değil, kullanıcının kendi alanında durur. Burada güvenilen hiçbir şey saklanmaz.
        /// </summary>
        static string BrowserData()
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RivaUninstaller", "Arayuz");
            var info = Directory.CreateDirectory(dir);
            try
            {
                var sec = info.GetAccessControl();
                sec.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User, FileSystemRights.FullControl,
                    InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
                info.SetAccessControl(sec);
            }
            catch (Exception ex) { Engine.WriteFile("Arayüz klasörü izni: " + ex.Message); }
            return dir;
        }

        void FlushLog()
        {
            var lines = new List<string>();
            while (Engine.Log.TryDequeue(out var l)) lines.Add(l);
            if (lines.Count > 0 && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(Bridge.Json(new Dictionary<string, object> { { "log", lines } }));
        }

        /// <summary>Pencereye bağlı küçük işler.</summary>
        sealed class Shell : IShell
        {
            readonly MainForm f;
            public Shell(MainForm f) { this.f = f; }
            public void Theme(bool dark) { Native.TitleBar(f.Handle, dark); }
            public string Browse()
            {
                using (var d = new FolderBrowserDialog { Description = Program.T("Programın klasörünü seç", "Choose the program folder"), ShowNewFolderButton = false })
                    return d.ShowDialog(f) == DialogResult.OK ? d.SelectedPath : "";
            }
            public void Send(object message)
            {
                try { f.BeginInvoke((Action)(() => { if (!f.IsDisposed && f.web.CoreWebView2 != null) f.web.CoreWebView2.PostWebMessageAsJson(Bridge.Json(message)); })); }
                catch (InvalidOperationException) { /* pencere kapandı */ }
            }
            public string PickSetup()
            {
                using (var d = new OpenFileDialog { Title = Program.T("Kurulum dosyasını seç", "Choose the setup file"), Filter = Program.T("Kurulum dosyaları", "Setup files") + "|*.exe;*.msi" })
                    return d.ShowDialog(f) == DialogResult.OK ? d.FileName : "";
            }
            public void Recycle(string path) { Native.Recycle(f.Handle, path); }
            public void Reload() { f.BeginInvoke((Action)f.ShowPage); }
            public void Quit() { f.BeginInvoke((Action)f.Close); }
            public string Hunt() { return Native.ExeUnderCursor(f.Handle); }
        }
    }
}
