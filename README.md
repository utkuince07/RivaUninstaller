# Riva Uninstaller

Windows ve Android için program kaldırıcı. Programı kaldırır, geride kalanları bulur ve silmek yerine karantinaya alır; bir şey bozulursa geri yüklersin.

![Genel bakış](docs/genel-bakis.png)

**[İndir](https://github.com/utkuince07/rivauninstaller/releases)** · **[Siteyi aç](https://rivauninstaller.vercel.app)** · Windows 10/11 için tek exe, Android 8 ve üstü için APK. Beta sürümdür.

## Ne yapar?

- **Disk haritası:** Programları kapladıkları yere ve son kullanım tarihine göre gösterir.
- **Kalıntı taraması:** Üç seviyede klasör, kayıt, hizmet, görev ve kısayol arar. Silmeden önce listeyi gösterir.
- **Karantina:** Kalıntıları geri alınabilir şekilde saklar.
- **Microsoft uygulamaları:** Edge, Copilot, OneDrive, Xbox gibi uygulamaları kaldırır ve geri gelmelerini engellemeye çalışır.
- **Zorla kaldırma:** Kaldırıcısı bozuk veya listede olmayan programlar için.
- **Başlangıç ve temizlik:** Açılışta çalışanları kapatır, geçici dosyaları siler.
- **Güncelleme:** Yeni sürüm çıkınca haber verir; tek düğmeyle indirir, SHA-256 ile doğrular ve yeniden açılır. Sen istemeden hiçbir şey inmez.
- **Deneme modu:** Ne yapılacağını gösterir, hiçbir şey silmez.

## Android sürümü

- Uygulamaları boyutuna, önbelleğine ve son kullanımına göre sıralar, disk haritasında gösterir.
- Seçtiklerini sırayla kaldırır. Her birinde Android'in kendi onay penceresi açılır; root gerekmez.
- Ortak depolamada kalan klasörleri bulur, karantinaya alır ve geri yükler. `Android/data` klasörlerini Android kendisi siler.
- Telefonla gelen uygulamaları [Shizuku](https://shizuku.rikka.app/) kuruluysa bilgisayarsız ve root'suz kaldırır, istersen geri getirir. Shizuku yoksa devre dışı bırakma sayfasını açar veya adb komutunu gösterir. Kritik sistem uygulamaları korunur.
- Yeni sürümü haber verir, SHA-256 ile doğrular ve kurar.

## Bilmen gerekenler

- Program yönetici izni ister ve imzasızdır; Windows SmartScreen uyarı gösterebilir.
- Programın kendi kaldırıcısının sildikleri, Microsoft uygulamaları ve temizlenen geçici dosyalar karantinaya girmez.
- İnternete yalnızca GitHub'da yeni sürüm var mı diye bakmak ve onu indirmek için bağlanır. Denetim Güncelleme sayfasından kapatılabilir.
- Arayüz için Microsoft WebView2 gerekir. Windows 11'de hazır gelir.

## Derleme

```bash
dotnet build RivaUninstaller.csproj -c Release -o out
```

Android (Gradle gerekmez, araçları kendisi indirir):

```bash
DENEME=1 android/build.sh
```

`DENEME=1` geçici anahtarla imzalar. Yayımlanan APK, depo sırlarındaki `ANDROID_KEYSTORE_B64` ve `ANDROID_KEYSTORE_PASS` ile imzalanır. Güncellemeler yalnızca aynı anahtarla kurulabilir; anahtarı kaybetme.

Arayüzleri (`ui/`, `android/ui/`) veya siteyi (`web/`) değiştirdiysen önce topla:

```bash
npm i --no-save lucide-static @fontsource-variable/bricolage-grotesque @fontsource-variable/figtree
python3 ui/build.py node_modules
```

| Dosya | Görevi |
|---|---|
| `Motor.psm1` | Kaldırma, tarama ve karantina motoru (PowerShell 5.1) |
| `Bridge.cs` | Arayüz ile motor arasındaki izinli komut listesi |
| `MainForm.cs` | WebView2 penceresi |
| `Updater.cs` | Uygulama içi güncelleme |
| `ui/` | Arayüz |
| `android/` | Android uygulaması; `ui/` telefon arayüzü, `test/` denemeler |
| `web/` | Tanıtım sayfasının kaynağı. Animasyonlar React ile `web/react/` içinde; site için `cd web && npm ci && npm run build` |
| `site/` | Yayımlanan site (Vercel); `index.html`, `deneme.html`, `telefon.html`, `404.html` ve `sahne.js` üretilir |

## Yeni sürüm çıkarma

1. `RivaUninstaller.csproj` içindeki sürümü artır, `site/surumler.json` başına notlarını ekle, `ui/build.py` çalıştır.
2. GitHub'da aynı numarayla (`v2.1.0` gibi) bir sürüm yayımla. Ön sürümler kullanıcılara bildirilmez.

`v` ile başlayan bir etiket gönderilince exe Windows'ta, APK Android 11, 14 ve 17 emülatörlerinde denenir, sonra ikisi birlikte yayımlanır.
