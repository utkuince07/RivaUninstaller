using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace Riva
{
    /// <summary>
    /// Uygulama içi güncelleme. Yeni sürüm yalnızca haber verilir, kullanıcı istemeden hiçbir şey inmez.
    /// Dosya bu deponun GitHub sürümünden alınır ve GitHub'ın bildirdiği SHA-256 özetiyle doğrulanır.
    /// Program yönetici olarak çalıştığı için kaynak adres dışarıdan (ayar, ortam değişkeni) değiştirilemez.
    /// </summary>
    static class Updater
    {
        const string Repo = "utkuince07/RivaUninstaller", FileName = "RivaUninstaller.exe";
        const int MaxList = 4 << 20; const long MaxFile = 100L << 20;
        static readonly Regex Tag = new Regex(@"^v\d{1,5}\.\d{1,5}\.\d{1,5}$", RegexOptions.CultureInvariant);
        static readonly Regex Digest = new Regex("^sha256:[0-9a-f]{64}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public sealed class Release
        {
            public Version Version; public string Date, Sha; public long Size; public List<string> Notes, NotesEn;
        }

        /// <summary>winget kendi kurduğu exe'nin özetini saklar. Exe'yi biz değiştirirsek winget onu artık güncelleyemez ve kaldıramaz.</summary>
        public static readonly bool Winget = Program.Exe.IndexOf("\\WinGet\\", StringComparison.OrdinalIgnoreCase) >= 0;

        public static Version Current { get { return typeof(Updater).Assembly.GetName().Version; } }

        static HttpWebResponse Get(string url)
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var q = (HttpWebRequest)WebRequest.Create(url);
            q.UserAgent = "RivaUninstaller"; q.Timeout = 15000; q.ReadWriteTimeout = 30000;
            q.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.BypassCache);
#if GUNCELLEME_TESTI
            // Ortak derleme makinelerinde GitHub'ın isteği sınırlamaması için; yayımlanan exe'de yoktur
            var token = Environment.GetEnvironmentVariable("GH_TOKEN");
            if (!string.IsNullOrEmpty(token) && url.StartsWith("https://api.github.com/", StringComparison.Ordinal)) q.Headers["Authorization"] = "Bearer " + token;
#endif
            var r = (HttpWebResponse)q.GetResponse();
            if (r.ResponseUri.Scheme != "https") { r.Dispose(); throw new InvalidOperationException("Güvenli olmayan adrese yönlendirildi"); }
            return r;
        }

        /// <summary>Yayımlanmış sürümler, en yenisi başta.</summary>
        public static List<Release> Fetch()
        {
            try
            {
                using (var r = Get("https://api.github.com/repos/" + Repo + "/releases?per_page=20"))
                using (var s = r.GetResponseStream())
                using (var m = new MemoryStream())
                {
                    var b = new byte[81920]; int n;
                    while ((n = s.Read(b, 0, b.Length)) > 0) { m.Write(b, 0, n); if (m.Length > MaxList) throw new InvalidOperationException("Sürüm bilgisi çok büyük"); }
                    return Parse(System.Text.Encoding.UTF8.GetString(m.ToArray()));
                }
            }
            catch (WebException ex)
            {
                Engine.WriteFile("Güncelleme denetimi: " + ex.Message);
                throw new InvalidOperationException("GitHub'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.");
            }
        }

        /// <summary>Taslak, ön sürüm ve doğrulanabilir exe'si olmayan sürümler atlanır.</summary>
        public static List<Release> Parse(string json)
        {
            var list = new List<Release>();
            foreach (var r in ((IEnumerable)new JavaScriptSerializer { MaxJsonLength = MaxList }.DeserializeObject(json)).OfType<Dictionary<string, object>>())
            {
                string S(Dictionary<string, object> d, string k) { return d.TryGetValue(k, out var v) ? v as string ?? "" : ""; }
                bool B(string k) { return r.TryGetValue(k, out var v) && v is bool b && b; }
                if (B("draft") || B("prerelease") || !Tag.IsMatch(S(r, "tag_name")) || !(r["assets"] is IEnumerable assets)) continue;
                var a = assets.OfType<Dictionary<string, object>>().FirstOrDefault(x => S(x, "name") == FileName);
                if (a == null || !Digest.IsMatch(S(a, "digest"))) continue;
                long size = Convert.ToInt64(a["size"]);
                if (size <= 0 || size > MaxFile) continue;
                var date = S(r, "published_at");
                list.Add(new Release { Version = new Version(S(r, "tag_name").Substring(1) + ".0"), Date = date.Length >= 10 ? date.Substring(0, 10) : "", Sha = S(a, "digest").Substring(7).ToLowerInvariant(), Size = size, Notes = Notes(English.Split(S(r, "body"))[0]), NotesEn = Notes(English.Split(S(r, "body") + "\n### English\n", 3)[1]) });
            }
            return list.OrderByDescending(x => x.Version).ToList();
        }

        /// <summary>Sürüm açıklamasında önce Türkçe, "### English" başlığından sonra İngilizce notlar bulunur.</summary>
        static readonly Regex English = new Regex(@"^#+ English\s*$", RegexOptions.Multiline | RegexOptions.CultureInvariant);

        static List<string> Notes(string body)
        {
            return body.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0 && l[0] != '#' && l.IndexOf("Full Changelog", StringComparison.Ordinal) < 0)
                .Select(l => l.TrimStart('-', '*', '•', ' ')).Where(l => l.Length > 0).Select(l => l.Length > 400 ? l.Substring(0, 400) + "…" : l).Take(40).ToList();
        }

        /// <summary>İndirir, doğrular, çalışan exe'nin yerine koyar ve yeni sürümü açar. Dönünce program kapanmalıdır.</summary>
        public static void Install(Release r, string exe, Action<double> progress)
        {
            var dir = Path.Combine(Engine.Dir, "Guncelleme");   // yalnızca yöneticiler yazabilir
            Directory.CreateDirectory(dir);
            var got = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".exe");
            try
            {
                try { Download(r, got, progress); }
                catch (Exception ex) when (ex is WebException || ex is IOException)
                {
                    Engine.WriteFile("Güncelleme indirme: " + ex);
                    throw new InvalidOperationException("İndirme tamamlanamadı. İnternet bağlantını ve disk alanını kontrol edip yeniden dene.");
                }
                var name = AssemblyName.GetAssemblyName(got);
                if (name.Name != "RivaUninstaller" || name.Version != r.Version) throw new InvalidOperationException("İndirilen dosya beklenen sürüm değil");
                Swap(got, exe, r.Sha, () => Process.Start(new ProcessStartInfo(exe, "--guncellendi " + Current.ToString(3) + " " + Process.GetCurrentProcess().Id) { UseShellExecute = false }).Dispose());
            }
            finally { try { File.Delete(got); } catch { } }
        }

        static void Download(Release r, string to, Action<double> progress)
        {
            using (var q = Get("https://github.com/" + Repo + "/releases/download/v" + r.Version.ToString(3) + "/" + FileName))
            using (var s = q.GetResponseStream())
            using (var f = new FileStream(to, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                var b = new byte[65536]; int n; long done = 0;
                while ((n = s.Read(b, 0, b.Length)) > 0)
                {
                    if ((done += n) > r.Size) throw new InvalidOperationException("İndirilen dosya beklenenden büyük");
                    f.Write(b, 0, n); progress((double)done / r.Size);
                }
            }
            using (var f = File.OpenRead(to)) if (Sha(f) != r.Sha) throw new InvalidOperationException("İndirilen dosya doğrulanamadı, kurulmadı");
        }

        static string Sha(Stream s) { using (var h = SHA256.Create()) return string.Concat(h.ComputeHash(s).Select(b => b.ToString("x2"))); }

        /// <summary>
        /// Çalışan exe silinemez ama adı değiştirilebilir. Bir adım olmazsa eski sürüm yerine döner.
        /// Exe'nin klasörüne başkaları da yazabilir: ara adlar rastgeledir, dosya yerine konduktan sonra yazmaya kilitli tutulup yeniden doğrulanır.
        /// </summary>
        public static void Swap(string got, string exe, string sha, Action launch)
        {
            var end = "." + Guid.NewGuid().ToString("N"); string next = exe + end + ".yeni", old = exe + end + ".eski";
            try { File.Copy(got, next, false); File.Move(exe, old); }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                Engine.WriteFile("Güncelleme: " + ex); try { File.Delete(next); } catch { }
                throw new InvalidOperationException("Programın bulunduğu klasöre yazılamıyor. Exe'yi başka bir klasöre taşıyıp yeniden dene.");
            }
            try
            {
                File.Move(next, exe);
                using (var f = new FileStream(exe, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (Sha(f) != sha) throw new InvalidOperationException("Yeni sürüm yerine konurken değişti, kurulmadı");
                    launch();
                }
            }
            catch
            {
                try { File.Delete(exe); } catch { }
                File.Move(old, exe);
                try { File.Delete(next); } catch { }
                throw;
            }
        }

        /// <summary>Önceki güncellemeden kalanları siler; eski sürüm kapanana kadar birkaç kez dener.</summary>
        public static void Clean(string exe)
        {
            var mine = new Regex("^" + Regex.Escape(Path.GetFileName(exe)) + @"\.[0-9a-f]{32}\.(eski|yeni)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            for (int i = 0; i < 10; i++)
            {
                bool left = false;
                try
                {
                    foreach (var f in Directory.GetFiles(Path.GetDirectoryName(exe)).Where(f => mine.IsMatch(Path.GetFileName(f)))) try { File.Delete(f); } catch { left = true; }
                }
                catch { }
                if (!left) return;
                Thread.Sleep(2000);
            }
        }
    }
}
