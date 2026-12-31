# Riva Uninstaller

**[Türkçe](README.md)**

Uninstaller for Windows and Android. It removes the program, finds what it left behind and moves that to quarantine instead of deleting it, so you can restore it if something breaks.

![Riva overview: a disk map of your programs](docs/overview-en.png)

**[Download](https://github.com/utkuince07/RivaUninstaller/releases/latest)** · **[Website and live demo](https://rivauninstaller.vercel.app/en)** · A single exe for Windows 10/11, an APK for Android 8 and later. Free beta, in English and Turkish.

## Windows

- **Disk map:** shows programs by size and last use.
- **Leftover scan:** looks for folders, registry keys, services, scheduled tasks and shortcuts at three levels. You see the list before anything is removed.
- **Quarantine:** keeps leftovers so you can restore them.
- **Uninstall several at once:** asks once, uninstalls the programs one after another and shows all leftovers in one list. Files of a program that is still installed are not touched.
- **Microsoft apps:** removes Edge, Copilot, OneDrive, Xbox and others, and tries to keep them from coming back.
- **Force uninstall:** for programs with a broken uninstaller or no entry in the list.
- **Install tracking:** compares the system before and after an install and notes what was added.
- **Large files:** lists files over 100 MB. Personal files can go to the Recycle Bin, program and system files are locked.
- **Startup and cleanup:** turns off startup programs and deletes temporary files.
- **Updates:** tells you about a new version, verifies it with SHA-256 and installs it only when you ask.
- **Dry run:** shows what would happen and deletes nothing.

![The dialog for uninstalling several programs](docs/batch-en.png)

## Android

| Overview | Pick several | Large files | Preinstalled apps |
|:-:|:-:|:-:|:-:|
| <img src="site/ekran/en/android-ozet.webp" width="200" alt="Disk map of your apps"> | <img src="site/ekran/en/android-kaldir.webp" width="200" alt="App list with three apps selected"> | <img src="site/ekran/en/android-dosyalar.webp" width="200" alt="List of large files on the phone"> | <img src="site/ekran/en/android-sistem.webp" width="200" alt="Remove completely button for a preinstalled app"> |

- Sorts apps by size, cache and last use, and uninstalls the ones you pick. Android asks you to confirm each one.
- Finds leftover folders in shared storage, quarantines and restores them.
- The **Files** tab lists videos, archives and other files over 50 MB. What you delete there is gone for good.
- Removes preinstalled apps without root or a computer when [Shizuku](https://shizuku.rikka.app/) is installed, and can bring them back. Critical system apps are protected.

## Good to know

- The Windows app needs administrator rights and is not signed, so SmartScreen may show a warning.
- What a program's own uninstaller deletes, Microsoft apps and cleaned temporary files do not go to quarantine.
- Riva goes online only to check GitHub for a new version and download it. You can turn the check off on the Updates page.
- The interface needs Microsoft WebView2, which comes with Windows 11.

Build and release steps are in the [Turkish README](README.md#derleme).
