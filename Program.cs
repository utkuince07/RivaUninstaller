using System;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Windows.Forms;

namespace Riva
{
    static class Program
    {
        public static byte[] Resource(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return null;
                var m = new MemoryStream(); s.CopyTo(m); return m.ToArray();
            }
        }

        public static readonly string Exe = Assembly.GetExecutingAssembly().Location;
        /// <summary>Güncellemeden sonraki ilk açılışta önceki sürüm, yoksa boş.</summary>
        public static string UpdatedFrom = "";

        [STAThread]
        static void Main(string[] args)
        {
            if (args.Length == 3 && args[0] == "--guncellendi" && Version.TryParse(args[1], out var old) && int.TryParse(args[2], out var pid))
            {
                UpdatedFrom = old.ToString();
                try { using (var p = System.Diagnostics.Process.GetProcessById(pid)) p.WaitForExit(15000); } catch { /* zaten kapanmış */ }
            }
            System.Threading.Tasks.Task.Run(() => Updater.Clean(Exe));
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                var dll = new AssemblyName(e.Name).Name;
                if (!dll.StartsWith("Microsoft.Web.WebView2.", StringComparison.Ordinal)) return null;
                var bytes = Resource(dll + ".dll");
                return bytes == null ? null : Assembly.Load(bytes);
            };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.ThreadException += (s, e) => Fail(e.Exception);
            try { SecureDataFolder(); Start(); }
            catch (Exception ex) { Fail(ex); }
            // Gömülü PowerShell'in iş parçacığı, pencere kapandıktan sonra da işlemi açık tutuyordu
            Environment.Exit(0);
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static void Start() { Application.Run(new MainForm()); }

        /// <summary>Program yönetici olarak çalışır; veri klasörüne yalnızca yöneticiler yazabilmeli.</summary>
        static void SecureDataFolder()
        {
            var dir = Directory.CreateDirectory(Engine.Dir);
            if ((dir.Attributes & FileAttributes.ReparsePoint) != 0) throw new InvalidOperationException("Veri klasörü bir bağlantı, güvenli değil: " + Engine.Dir);
            var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
            var sec = new DirectorySecurity();
            sec.SetAccessRuleProtection(true, false);
            sec.SetOwner(admins);
            const InheritanceFlags all = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
            sec.AddAccessRule(new FileSystemAccessRule(admins, FileSystemRights.FullControl, all, PropagationFlags.None, AccessControlType.Allow));
            sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), FileSystemRights.FullControl, all, PropagationFlags.None, AccessControlType.Allow));
            sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null), FileSystemRights.ReadAndExecute, all, PropagationFlags.None, AccessControlType.Allow));
            dir.SetAccessControl(sec);
        }

        public static void Fail(Exception ex)
        {
            Engine.WriteFile(ex.ToString());
            MessageBox.Show(ex.Message + "\n\nAyrıntı: " + Engine.Dir, "Riva Uninstaller", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
