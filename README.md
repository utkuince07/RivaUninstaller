# Riva Uninstaller

Windows 10 ve 11 için program kaldırıcı. Programı kaldırır, geride kalanları bulur ve silmek yerine karantinaya alır; bir şey bozulursa geri yüklersin.

![Genel bakış](docs/genel-bakis.png)

**[İndir](https://github.com/utkuince07/rivauninstaller/releases)** · **[Siteyi aç](https://rivauninstaller.vercel.app)** · Tek exe, kurulum yok. Beta sürümdür.

## Ne yapar?

- **Disk haritası:** Programları kapladıkları yere ve son kullanım tarihine göre gösterir.
- **Kalıntı taraması:** Üç seviyede klasör, kayıt, hizmet, görev ve kısayol arar. Silmeden önce listeyi gösterir.
- **Karantina:** Kalıntıları geri alınabilir şekilde saklar.
- **Microsoft uygulamaları:** Edge, Copilot, OneDrive, Xbox gibi uygulamaları kaldırır ve geri gelmelerini engellemeye çalışır.
- **Zorla kaldırma:** Kaldırıcısı bozuk veya listede olmayan programlar için.
- **Başlangıç ve temizlik:** Açılışta çalışanları kapatır, geçici dosyaları siler.
- **Deneme modu:** Ne yapılacağını gösterir, hiçbir şey silmez.

## Bilmen gerekenler

- Program yönetici izni ister ve imzasızdır; Windows SmartScreen uyarı gösterebilir.
- Programın kendi kaldırıcısının sildikleri, Microsoft uygulamaları ve temizlenen geçici dosyalar karantinaya girmez.
- Arayüz için Microsoft WebView2 gerekir. Windows 11'de hazır gelir.

## Derleme

```bash
dotnet build RivaUninstaller.csproj -c Release -o out
```

Arayüzü (`ui/`) değiştirdiysen önce tek dosyaya topla:

```bash
npm i --no-save lucide-static @fontsource-variable/bricolage-grotesque @fontsource-variable/figtree
python3 ui/build.py node_modules
```

| Dosya | Görevi |
|---|---|
| `Motor.psm1` | Kaldırma, tarama ve karantina motoru (PowerShell 5.1) |
| `Bridge.cs` | Arayüz ile motor arasındaki izinli komut listesi |
| `MainForm.cs` | WebView2 penceresi |
| `ui/` | Arayüz |
| `site/` | Tanıtım sitesi (Vercel) |

`v` ile başlayan bir etiket gönderilince exe Windows'ta derlenir, açılıp denenir ve yayımlanır.
