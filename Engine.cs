using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Riva
{
    /// <summary>Gömülü PowerShell motorunu arka planda, tek seferde bir iş olacak şekilde çalıştırır.</summary>
    static class Engine
    {
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "RivaUninstaller");
        static readonly string LogFile = Path.Combine(Dir, "gunluk-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".txt");
        public static readonly ConcurrentQueue<string> Log = new ConcurrentQueue<string>();
        static readonly SemaphoreSlim Gate = new SemaphoreSlim(1, 1);
        static Runspace runspace;

        public static void WriteFile(string text)
        {
            try { Directory.CreateDirectory(Dir); File.AppendAllText(LogFile, text + Environment.NewLine, Encoding.UTF8); } catch { }
        }

        static void Open()
        {
            if (runspace != null) return;
            Directory.CreateDirectory(Dir);
            // Yalnızca bu işlem için: Windows'un kendi modülleri (Appx, Dism) yüklenebilsin.
            Environment.SetEnvironmentVariable("PSExecutionPolicyPreference", "Bypass");
            string text;
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("Motor.psm1"))
            using (var r = new StreamReader(s)) text = r.ReadToEnd();
            var rs = RunspaceFactory.CreateRunspace();
            rs.ApartmentState = ApartmentState.STA;
            rs.ThreadOptions = PSThreadOptions.ReuseThread;
            rs.Open();
            using (var ps = PowerShell.Create())
            {
                ps.Runspace = rs;
                ps.AddScript("param($t) $ProgressPreference='SilentlyContinue'; $null = New-Module -Name Motor -ScriptBlock ([scriptblock]::Create($t))", false).AddArgument(text);
                ps.Invoke();
                if (ps.HadErrors) throw new InvalidOperationException("Motor yüklenemedi: " + ps.Streams.Error.FirstOrDefault());
            }
            runspace = rs;
        }

        public static async Task<List<PSObject>> Run(string command, bool test, IDictionary args = null)
        {
            await Gate.WaitAsync();
            try
            {
                return await Task.Run(() =>
                {
                    Open();
                    using (var ps = PowerShell.Create())
                    {
                        ps.Runspace = runspace;
                        ps.AddCommand("Initialize-Core").AddParameter("Simulate", test).AddParameter("LogQueue", Log).AddParameter("LogFile", LogFile);
                        ps.Invoke();
                        // Ayrı çağrı: AddStatement ile zincirlenirse motorun "throw" hatası buraya ulaşmaz
                        ps.Commands.Clear(); ps.AddCommand(command);
                        if (args != null) ps.AddParameters(args);
                        var result = ps.Invoke().Where(x => x != null).ToList();
                        foreach (var e in ps.Streams.Error) WriteFile("  (ayrıntı) " + e);
                        return result;
                    }
                });
            }
            finally { Gate.Release(); }
        }
    }
}
