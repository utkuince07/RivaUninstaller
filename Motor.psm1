# Riva Uninstaller - kaldırma motoru (arayüzden bağımsız)
# Windows PowerShell 5.1 ile uyumludur.

$script:Simulate = $true
$script:LogQueue = $null
$script:LogFile = $null
$script:StateKey = 'HKLM:\SOFTWARE\ZorlaKaldir\Engeller'
$script:EdgeAppGuid = '{56EB18F8-B008-4CBD-B6D2-8C97FE7E9062}'

function Initialize-Core {
    param([bool]$Simulate = $true, $LogQueue, [string]$LogFile)
    $script:Simulate = $Simulate
    $script:LogQueue = $LogQueue
    $script:LogFile = $LogFile
    # Türkçe yerel ayarda I/ı dönüşümü karşılaştırmaları bozar.
    [Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture
}

function Write-Log {
    param([string]$Text)
    $line = '{0:HH:mm:ss}  {1}' -f (Get-Date), $Text
    if ($null -ne $script:LogQueue) { $script:LogQueue.Enqueue($line) }
    if ($script:LogFile) { try { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding UTF8 } catch { } }
}

# Sistemi değiştiren her işlem buradan geçer; simülasyonda yalnızca günlüğe yazılır.
function Invoke-Step {
    param([string]$Text, [scriptblock]$Action)
    if ($script:Simulate) { Write-Log "[DENEME] $Text"; return $true }
    try { $null = & $Action; Write-Log "[TAMAM] $Text"; return $true }
    catch { Write-Log "[HATA] $Text -> $($_.Exception.Message)"; return $false }
}

function Test-Match {
    param([string]$Text, [string]$Pattern)
    [regex]::IsMatch($Text, $Pattern, 'IgnoreCase, CultureInvariant')
}

# ---------------------------------------------------------------- Yol güvenliği

function Get-NormalPath {
    param([string]$Path)
    if (-not $Path) { return '' }
    $Path.Trim().Trim('"').Replace('/', '\').TrimEnd('\')
}

function Test-Inside {
    param([string]$Child, [string]$Parent)
    $c = Get-NormalPath $Child; $p = Get-NormalPath $Parent
    if (-not $c -or -not $p) { return $false }
    $c.Equals($p, 'OrdinalIgnoreCase') -or $c.StartsWith("$p\", 'OrdinalIgnoreCase')
}

function Test-SafePath {
    # Klasör silinebilir mi? Şüpheli her durumda $false döner.
    param([string]$Path)
    $p = Get-NormalPath $Path
    if ($p -notmatch '^[A-Za-z]:\\[^\\]+\\[^\\]+') { return $false }   # en az iki düzey derin
    if ($p -match '[*?<>|%]' -or $p.Substring(2).Contains(':')) { return $false }
    if ($p -match '\\\.{1,2}(\\|$)' -or $p -match '\\\\' -or $p -match '~\d' -or $p -match '[. ](\\|$)') { return $false }

    # Bu klasörler ve içlerindeki her şey yasak
    $trees = @($env:SystemRoot)
    foreach ($pf in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if (-not $pf) { continue }
        $trees += "$pf\Common Files", "$pf\WindowsApps", "$pf\ModifiableWindowsApps", "$pf\Windows Defender",
                  "$pf\Microsoft\EdgeWebView", "$pf\Microsoft\EdgeCore", "$pf\Microsoft\EdgeUpdate"
    }
    $trees += "$env:ProgramData\Microsoft"
    foreach ($t in $trees) { if ($t -and (Test-Inside $p $t)) { return $false } }

    # Bu klasörlerin kendisi ve üst klasörleri yasak, içleri serbest
    $exact = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramData, $env:USERPROFILE, $env:PUBLIC,
               $env:APPDATA, $env:LOCALAPPDATA, $env:TEMP, $env:OneDrive)
    foreach ($pf in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:APPDATA, $env:LOCALAPPDATA)) { if ($pf) { $exact += "$pf\Microsoft" } }
    if ($env:LOCALAPPDATA) { $exact += "$env:LOCALAPPDATA\Programs", "$env:LOCALAPPDATA\Packages", "$env:LOCALAPPDATA\Microsoft\Windows" }
    if ($env:APPDATA) { $exact += "$env:APPDATA\Microsoft\Windows" }
    foreach ($base in @($env:USERPROFILE, $env:OneDrive)) {
        if ($base) { foreach ($n in 'Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive') { $exact += "$base\$n" } }
    }
    foreach ($n in 'Desktop', 'MyDocuments', 'MyPictures', 'MyMusic', 'MyVideos') { $exact += [Environment]::GetFolderPath($n) }
    foreach ($t in @($exact + $trees)) { if ($t -and (Test-Inside $t $p)) { return $false } }
    # Başka bir kullanıcının profil kökü
    $users = "$env:SystemDrive\Users"
    if ((Test-Inside $p $users) -and $p.Split('\').Count -le 3) { return $false }
    return $true
}

# ---------------------------------------------------------------- Silme yardımcıları

function Stop-FolderProcesses {
    param([string]$Folder)
    foreach ($proc in @(Get-Process -ErrorAction SilentlyContinue)) {
        if ($proc.Id -eq $PID) { continue }
        $path = $null; try { $path = $proc.Path } catch { }
        if ($path -and (Test-Inside $path $Folder)) {
            $null = Invoke-Step "İşlem kapat: $($proc.ProcessName) ($($proc.Id))" { Stop-Process -Id $proc.Id -Force -ErrorAction Stop }
        }
    }
}

function Get-TreeItems {
    # Bağlantı noktalarının (junction/symlink) içine girmeden ağacı listeler.
    param([string]$Root)
    $stack = New-Object 'System.Collections.Generic.Stack[string]'
    $stack.Push($Root)
    while ($stack.Count) {
        $dir = $stack.Pop(); Get-Item -LiteralPath $dir -Force -ErrorAction SilentlyContinue
        foreach ($i in @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue)) {
            $link = [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
            if ($i.PSIsContainer -and -not $link) { $stack.Push($i.FullName) } elseif (-not $link) { $i }
        }
    }
}

function Register-DeleteOnReboot {
    param([string]$Path)
    if (-not ('ZK.Native' -as [type])) {
        Add-Type -Namespace ZK -Name Native -MemberDefinition '[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool MoveFileEx(string a, string b, int f);'
    }
    # [NullString]: PowerShell $null değerini boş metne çevirir, API ise gerçek null ister.
    if (-not [ZK.Native]::MoveFileEx($Path, [NullString]::Value, 4)) { throw "Yeniden başlatmada silme kaydı yapılamadı: $Path" }
}

function Invoke-Rd {
    # Yol, komut satırına değil ortam değişkenine yazılır; böylece "&" gibi karakterler komut sayılmaz.
    param([string]$Path)
    $env:ZK_DEL = $Path
    try { Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList '/d /v:on /c rd /s /q "!ZK_DEL!"' -WindowStyle Hidden -Wait -ErrorAction Stop }
    finally { $env:ZK_DEL = $null }
}

function Test-RemovableFolder {
    param([string]$Path)
    if (-not (Test-SafePath $Path)) { Write-Log "[KORUMA] Dokunulmadı, korunan yol: $Path"; return $false }
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if (-not $item) { return $false }
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Write-Log "[KORUMA] Bağlantı klasörü, dokunulmadı: $Path"; return $false }
    if (-not $item.PSIsContainer) { Write-Log "[KORUMA] Klasör değil, dokunulmadı: $Path"; return $false }
    $true
}

function Remove-FolderForce {
    param([string]$Path)
    $Path = Get-NormalPath $Path
    if (-not (Test-RemovableFolder $Path)) { return }
    Stop-FolderProcesses $Path
    $null = Invoke-Step "Klasörü sil: $Path" {
        # rd, bağlantı noktalarının hedefini silmez.
        Invoke-Rd $Path
        if (-not (Test-Path -LiteralPath $Path)) { return }
        Write-Log '  Erişim engeli var, sahiplik alınıyor...'
        foreach ($i in @(Get-TreeItems $Path)) {
            $null = & takeown.exe /a /f $i.FullName 2>&1
            $null = & icacls.exe $i.FullName /grant '*S-1-5-32-544:F' /c /q 2>&1
        }
        Invoke-Rd $Path
        if (-not (Test-Path -LiteralPath $Path)) { return }
        # Kalanlar kilitli: önce içerik, sonra klasörler
        $left = @(Get-TreeItems $Path | Sort-Object { $_.FullName.Length } -Descending)
        foreach ($i in $left) { Register-DeleteOnReboot $i.FullName }
        Write-Log "  $($left.Count) kilitli öğe yeniden başlatınca silinecek."
    }
}

function Remove-ShortcutsTo {
    param([string]$Folder)
    foreach ($s in @(Find-Shortcuts $Folder)) {
        $null = Invoke-Step "Kısayolu sil: $s" { Remove-Item -LiteralPath $s -Force -ErrorAction Stop }
    }
}

function Find-Shortcuts {
    param([string]$Folder)
    $dirs = @("$env:ProgramData\Microsoft\Windows\Start Menu", "$env:APPDATA\Microsoft\Windows\Start Menu", "$env:PUBLIC\Desktop",
              [Environment]::GetFolderPath('Desktop'), "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch")
    try { $shell = New-Object -ComObject WScript.Shell -ErrorAction Stop } catch { return }
    foreach ($d in $dirs) {
        if (-not $d -or -not (Test-Path -LiteralPath $d)) { continue }
        foreach ($l in @(Get-ChildItem -LiteralPath $d -Filter *.lnk -Recurse -Force -ErrorAction SilentlyContinue)) {
            try { if (Test-Inside $shell.CreateShortcut($l.FullName).TargetPath $Folder) { $l.FullName } } catch { }
        }
    }
}

# ---------------------------------------------------------------- Çalıştırma

function Split-CommandLine {
    param([string]$Command)
    $c = [Environment]::ExpandEnvironmentVariables("$Command").Trim()
    if ($c -match '^"([^"]+)"\s*(.*)$') { return [pscustomobject]@{ File = $Matches[1]; Args = $Matches[2] } }
    $m = [regex]::Match($c, '^(.+?\.(?:exe|cmd|bat))(?:\s+(.*))?$', 'IgnoreCase, CultureInvariant')
    if ($m.Success) { return [pscustomobject]@{ File = $m.Groups[1].Value; Args = $m.Groups[2].Value } }
    $a = $c.Split(' ', 2)
    [pscustomobject]@{ File = $a[0]; Args = $(if ($a.Count -gt 1) { $a[1] } else { '' }) }
}

function Start-AndWait {
    param([string]$File, [string]$Arguments, [int]$TimeoutSec = 600)
    $p = @{ FilePath = $File; PassThru = $true; ErrorAction = 'Stop' }
    if ($Arguments) { $p.ArgumentList = $Arguments }
    $proc = Start-Process @p
    $null = $proc.Handle   # ExitCode okunabilsin
    if (-not $proc.WaitForExit($TimeoutSec * 1000)) { throw "Süre doldu ($TimeoutSec sn), program hâlâ açık" }
    Write-Log "  Çıkış kodu: $($proc.ExitCode)"
}

function New-SafetyPoint {
    Invoke-Step 'Sistem geri yükleme noktası oluştur' {
        Enable-ComputerRestore -Drive "$env:SystemDrive\" -ErrorAction Stop
        $k = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
        $n = 'SystemRestorePointCreationFrequency'
        $old = (Get-ItemProperty -LiteralPath $k -ErrorAction SilentlyContinue).$n
        Set-ItemProperty -LiteralPath $k -Name $n -Value 0 -Type DWord   # Windows'un 24 saat sınırını geçici kaldırır
        try { Checkpoint-Computer -Description 'Riva Uninstaller oncesi' -RestorePointType APPLICATION_UNINSTALL -ErrorAction Stop }
        finally {
            if ($null -eq $old) { Remove-ItemProperty -LiteralPath $k -Name $n -ErrorAction SilentlyContinue }
            else { Set-ItemProperty -LiteralPath $k -Name $n -Value $old -Type DWord }
        }
    }
}

# ---------------------------------------------------------------- Mağaza (Appx) uygulamaları

$script:CoreAppx = '^(Microsoft\.WindowsStore|Microsoft\.StorePurchaseApp|Microsoft\.DesktopAppInstaller|Microsoft\.SecHealthUI|Microsoft\.Windows\.(ShellExperienceHost|StartMenuExperienceHost)|MicrosoftWindows\.Client\.(CBS|Core|FileExp)|Microsoft\.(VCLibs|NET|UI\.Xaml|WindowsAppRuntime|Services\.Store).*|windows\.immersivecontrolpanel)$'

function Remove-AppxForce {
    param([string]$Name)
    if (Test-Match $Name $script:CoreAppx) { Write-Log "[KORUMA] Windows için gerekli, atlandı: $Name"; return }
    # Yeni kullanıcı hesaplarına kurulmasın
    foreach ($pp in @(Get-AppxProvisionedPackage -Online -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq $Name })) {
        $null = Invoke-Step "Windows imajından çıkar: $Name" { Remove-AppxProvisionedPackage -Online -PackageName $pp.PackageName -ErrorAction Stop }
    }
    $pkgs = @(Get-AppxPackage -AllUsers -Name $Name -ErrorAction SilentlyContinue)
    if (-not $pkgs.Count) { Write-Log "Kurulu değil: $Name"; return }
    foreach ($pkg in $pkgs) {
        $full = $pkg.PackageFullName
        $null = Invoke-Step "Uygulamayı kaldır: $full" {
            try { Remove-AppxPackage -Package $full -AllUsers -ErrorAction Stop; return } catch { Write-Log "  Normal kaldırma reddedildi, zorlanıyor: $($_.Exception.Message)" }
            # "Kaldırılamaz" işaretli paketler: ömrü dolmuş olarak kaydedilince kaldırılabilir
            $eol = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\EndOfLife'
            $sids = @('S-1-5-18') + @($pkg.PackageUserInformation | ForEach-Object { $_.UserSecurityId.Sid } | Where-Object { $_ })
            $keys = @($sids | Select-Object -Unique | ForEach-Object { "$eol\$_\$full" })
            try {
                foreach ($k in $keys) { $null = New-Item -Path $k -Force -ErrorAction Stop }
                Remove-AppxPackage -Package $full -AllUsers -ErrorAction Stop
            } finally { foreach ($k in $keys) { Remove-Item -LiteralPath $k -Recurse -Force -ErrorAction SilentlyContinue } }
        }
    }
    if (-not $script:Simulate -and @(Get-AppxPackage -AllUsers -Name $Name -ErrorAction SilentlyContinue).Count) { Write-Log "[UYARI] Hâlâ görünüyor (yeniden başlatma gerekebilir): $Name" }
}

# ---------------------------------------------------------------- Geri gelmeyi engelleme

function Get-BlockList {
    param([string]$Id)
    $pol = 'HKLM:\SOFTWARE\Policies\Microsoft'
    $cu = 'HKCU:\Software'
    $rows = @(
        ,@('Edge', "$pol\EdgeUpdate", "Install$script:EdgeAppGuid", 0)
        ,@('Edge', 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate', 'DoNotUpdateToEdgeWithChromium', 1)
        ,@('Copilot', "$pol\Windows\WindowsCopilot", 'TurnOffWindowsCopilot', 1)
        ,@('Copilot', "$cu\Policies\Microsoft\Windows\WindowsCopilot", 'TurnOffWindowsCopilot', 1)
        ,@('Copilot', "$cu\Microsoft\Windows\CurrentVersion\Explorer\Advanced", 'ShowCopilotButton', 0)
        ,@('Recall', "$pol\Windows\WindowsAI", 'DisableAIDataAnalysis', 1)
        ,@('Recall', "$pol\Windows\WindowsAI", 'AllowRecallEnablement', 0)
        ,@('OneDrive', "$pol\Windows\OneDrive", 'DisableFileSyncNGSC', 1)
        ,@('Widgets', "$pol\Dsh", 'AllowNewsAndInterests', 0)
        ,@('Genel', "$pol\Windows\CloudContent", 'DisableWindowsConsumerFeatures', 1)
        ,@('Genel', "$cu\Microsoft\Windows\CurrentVersion\ContentDeliveryManager", 'SilentInstalledAppsEnabled', 0)
    )
    foreach ($r in $rows) { if ($r[0] -eq $Id) { [pscustomobject]@{ Path = $r[1]; Name = $r[2]; Value = $r[3] } } }
}

function Set-Blocks {
    param([string]$Id)
    foreach ($b in @(Get-BlockList $Id)) {
        $null = Invoke-Step "Engel koy: $($b.Name) = $($b.Value)" {
            $old = (Get-ItemProperty -LiteralPath $b.Path -ErrorAction SilentlyContinue).($b.Name)
            if ($old -eq $b.Value -and $null -ne $old) { return }
            # Eski değer saklanır ki "Engelleri geri al" tam olarak geri dönebilsin
            if (-not (Test-Path -LiteralPath $script:StateKey)) { $null = New-Item -Path $script:StateKey -Force -ErrorAction Stop }
            $id2 = "$($b.Path)|$($b.Name)"
            if ($null -eq (Get-Item -LiteralPath $script:StateKey).GetValue($id2)) {
                $null = New-ItemProperty -LiteralPath $script:StateKey -Name $id2 -Value $(if ($null -eq $old) { 'YOK' } else { "$old" }) -PropertyType String -ErrorAction Stop
            }
            if (-not (Test-Path -LiteralPath $b.Path)) { $null = New-Item -Path $b.Path -Force -ErrorAction Stop }
            $null = New-ItemProperty -LiteralPath $b.Path -Name $b.Name -Value $b.Value -PropertyType DWord -Force -ErrorAction Stop
        }
    }
}

function Undo-Blocks {
    if (-not (Test-Path -LiteralPath $script:StateKey)) { Write-Log 'Geri alınacak engel yok.'; return }
    $key = Get-Item -LiteralPath $script:StateKey
    foreach ($id in @($key.GetValueNames())) {
        $path, $name = $id.Split('|', 2); $old = $key.GetValue($id)
        $null = Invoke-Step "Engeli geri al: $name" {
            if ($old -eq 'YOK') { Remove-ItemProperty -LiteralPath $path -Name $name -Force -ErrorAction SilentlyContinue }
            else { $null = New-ItemProperty -LiteralPath $path -Name $name -Value ([int]$old) -PropertyType DWord -Force -ErrorAction Stop }
            Remove-ItemProperty -LiteralPath $script:StateKey -Name $id -ErrorAction Stop
        }
    }
}

# ---------------------------------------------------------------- Özel kaldırıcılar

function Get-EdgeRoot {
    foreach ($pf in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if ($pf -and (Test-Path -LiteralPath "$pf\Microsoft\Edge\Application\msedge.exe")) { return "$pf\Microsoft\Edge" }
    }
}

function Remove-Edge {
    $root = Get-EdgeRoot
    if (-not $root) { Write-Log 'Edge masaüstü sürümü kurulu değil.' }
    else {
        $null = Invoke-Step 'Edge işlemlerini kapat' { Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue }
        $setup = Get-ChildItem -Path "$root\Application\*\Installer\setup.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($setup) {
            $null = Invoke-Step "Edge'in kendi kaldırıcısını zorla çalıştır" {
                $dev = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdateDev'
                $stubDir = "$env:SystemRoot\SystemApps\Microsoft.MicrosoftEdge_8wekyb3d8bbwe"
                $stub = "$stubDir\MicrosoftEdge.exe"
                $madeDir = -not (Test-Path -LiteralPath $stubDir); $madeStub = -not (Test-Path -LiteralPath $stub); $madeDev = -not (Test-Path -LiteralPath $dev)
                try {
                    # Kaldırıcı bu iki işareti görünce bölge kısıtına takılmadan çalışır
                    try {
                        if ($madeDev) { $null = New-Item -Path $dev -Force -ErrorAction Stop }
                        $null = New-ItemProperty -LiteralPath $dev -Name AllowUninstall -Value 1 -PropertyType DWord -Force -ErrorAction Stop
                        if ($madeStub) { $null = New-Item -Path $stub -ItemType File -Force -ErrorAction Stop }
                    } catch { Write-Log "  İşaret eklenemedi: $($_.Exception.Message)" }
                    Start-AndWait $setup.FullName '--uninstall --system-level --force-uninstall --verbose-logging' 180
                    for ($i = 0; $i -lt 20 -and (Get-EdgeRoot); $i++) { Start-Sleep 1 }
                } finally {
                    if ($madeStub) { Remove-Item -LiteralPath $stub -Force -ErrorAction SilentlyContinue }
                    if ($madeDir) { Remove-Item -LiteralPath $stubDir -Force -ErrorAction SilentlyContinue }
                    if ($madeDev) { Remove-Item -LiteralPath $dev -Force -ErrorAction SilentlyContinue }
                    else { Remove-ItemProperty -LiteralPath $dev -Name AllowUninstall -ErrorAction SilentlyContinue }
                }
            }
        }
        if ($script:Simulate -or (Get-EdgeRoot)) {
            Write-Log 'Edge kaldırıcısı başarısız olursa dosyalar doğrudan silinir:'
            Remove-FolderForce $root
            $keys = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Microsoft Edge',
                    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Microsoft Edge',
                    'HKLM:\SOFTWARE\Clients\StartMenuInternet\Microsoft Edge',
                    'HKLM:\SOFTWARE\Microsoft\Active Setup\Installed Components\{9459C573-B17A-45AE-9F64-1857B5D58CEE}'
            foreach ($k in $keys) { if (Test-Path -LiteralPath $k) { $null = Invoke-Step "Kayıt anahtarını sil: $k" { Remove-Item -LiteralPath $k -Recurse -Force -ErrorAction Stop } } }
        }
        Remove-ShortcutsTo $root
        if (-not $script:Simulate) { if (Get-EdgeRoot) { Write-Log '[UYARI] Edge dosyaları hâlâ duruyor; yeniden başlatınca tekrar kontrol et.' } else { Write-Log '[TAMAM] Edge kaldırıldı. (Yer imleri ve şifrelerin olduğu profil klasörüne dokunulmadı.)' } }
    }
    Remove-AppxForce 'Microsoft.MicrosoftEdge.Stable'
}

function Remove-OneDrive {
    $exe = @()
    foreach ($h in 'HKCU:', 'HKLM:', 'HKLM:\SOFTWARE\WOW6432Node') {
        $base = if ($h.EndsWith(':')) { "$h\Software" } else { $h }
        $u = (Get-ItemProperty -LiteralPath "$base\Microsoft\Windows\CurrentVersion\Uninstall\OneDriveSetup.exe" -ErrorAction SilentlyContinue).UninstallString
        if ($u) { $exe += Split-CommandLine $u }
    }
    if (-not $exe.Count) {
        foreach ($f in "$env:SystemRoot\System32\OneDriveSetup.exe", "$env:SystemRoot\SysWOW64\OneDriveSetup.exe") {
            if (Test-Path -LiteralPath $f) { $exe += [pscustomobject]@{ File = $f; Args = '/uninstall' }; break }
        }
    }
    if (-not $exe.Count) { Write-Log 'OneDrive kaldırıcısı bulunamadı.' ; return }
    $null = Invoke-Step 'OneDrive işlemini kapat' { Get-Process OneDrive -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue }
    foreach ($e in $exe) { $null = Invoke-Step "OneDrive kaldırıcısını çalıştır: $($e.File)" { Start-AndWait $e.File $e.Args 180 } }
    Write-Log 'OneDrive klasöründeki kişisel dosyalarına dokunulmadı.'
}

function Disable-Recall {
    $f = Get-WindowsOptionalFeature -Online -FeatureName Recall -ErrorAction SilentlyContinue
    if (-not $f) { Write-Log 'Recall bu bilgisayarda yok.'; return }
    if ("$($f.State)" -like 'Disabled*') { Write-Log 'Recall zaten kapalı.'; return }
    $null = Invoke-Step 'Recall özelliğini Windows bileşenlerinden kaldır' { Disable-WindowsOptionalFeature -Online -FeatureName Recall -Remove -NoRestart -ErrorAction Stop }
}

# ---------------------------------------------------------------- Katalog

function Get-Catalog {
    $rows = @(
        ,@('Edge', 'Microsoft Edge', 'Tarayıcı. WebView2 korunur (birçok program ona ihtiyaç duyar).', @())
        ,@('Copilot', 'Copilot', 'Yapay zekâ asistanı ve görev çubuğu düğmesi.', @('Microsoft.Copilot', 'Microsoft.Windows.Ai.Copilot.Provider'))
        ,@('M365', 'Microsoft 365 Copilot / Office Hub', 'Word ve Excel silinmez, yalnızca tanıtım/merkez uygulaması.', @('Microsoft.MicrosoftOfficeHub'))
        ,@('Recall', 'Recall (Geri Çağırma)', 'Ekran görüntüsü kaydeden özellik (Copilot+ PC).', @())
        ,@('OneDrive', 'OneDrive', 'Yalnızca bulutta duran dosyalar bu PC''den açılamaz; önce eşitle.', @())
        ,@('Teams', 'Microsoft Teams', 'Kişisel ve yeni Teams.', @('MSTeams', 'MicrosoftTeams'))
        ,@('Outlook', 'Yeni Outlook', 'Klasik Office Outlook etkilenmez.', @('Microsoft.OutlookForWindows'))
        ,@('Mail', 'Posta ve Takvim (eski)', 'Windows 10 posta uygulaması.', @('microsoft.windowscommunicationsapps'))
        ,@('Widgets', 'Pencere öğeleri (Widgets)', 'Görev çubuğundaki haber/hava paneli.', @('MicrosoftWindows.Client.WebExperience', 'Microsoft.WidgetsPlatformRuntime'))
        ,@('Bing', 'Bing: Haberler, Hava Durumu, Arama', '', @('Microsoft.BingNews', 'Microsoft.BingWeather', 'Microsoft.BingSearch'))
        ,@('Cortana', 'Cortana', '', @('Microsoft.549981C3F5F10'))
        ,@('Clipchamp', 'Clipchamp', 'Video düzenleyici.', @('Clipchamp.Clipchamp'))
        ,@('Xbox', 'Xbox ve Game Bar', 'Game Pass oyunları ve Win+G çalışmaz. Oturum bileşeni korunur.', @('Microsoft.GamingApp', 'Microsoft.XboxApp', 'Microsoft.XboxGamingOverlay', 'Microsoft.XboxGameOverlay', 'Microsoft.Xbox.TCUI', 'Microsoft.XboxSpeechToTextOverlay'))
        ,@('Solitaire', 'Solitaire Collection', '', @('Microsoft.MicrosoftSolitaireCollection'))
        ,@('Phone', 'Telefon Bağlantısı', '', @('Microsoft.YourPhone', 'MicrosoftWindows.CrossDevice'))
        ,@('Help', 'Yardım Al, İpuçları, Geri Bildirim', '', @('Microsoft.GetHelp', 'Microsoft.Getstarted', 'Microsoft.WindowsFeedbackHub'))
        ,@('Family', 'Aile (Family Safety)', '', @('MicrosoftCorporationII.MicrosoftFamily'))
        ,@('Assist', 'Hızlı Yardım (Quick Assist)', 'Uzaktan destek aracı.', @('MicrosoftCorporationII.QuickAssist'))
        ,@('Media', 'Medya Oynatıcı, Filmler ve TV', 'Başka oynatıcın yoksa bırak.', @('Microsoft.ZuneMusic', 'Microsoft.ZuneVideo'))
        ,@('Todo', 'Microsoft To Do', '', @('Microsoft.Todos'))
        ,@('Automate', 'Power Automate', '', @('Microsoft.PowerAutomateDesktop'))
        ,@('Misc', 'Haritalar, Kişiler, Skype, Dev Home', '', @('Microsoft.WindowsMaps', 'Microsoft.People', 'Microsoft.SkypeApp', 'Microsoft.Windows.DevHome'))
        ,@('3D', '3D Görüntüleyici, Karma Gerçeklik', '', @('Microsoft.Microsoft3DViewer', 'Microsoft.MixedReality.Portal'))
        ,@('OneNote', 'OneNote (Mağaza sürümü)', 'Office içindeki OneNote etkilenmez.', @('Microsoft.Office.OneNote'))
    )
    foreach ($r in $rows) { [pscustomobject]@{ Id = $r[0]; Name = $r[1]; Desc = $r[2]; Appx = $r[3]; Selected = $false } }
}

function Test-CatalogInstalled {
    # Kurulu katalog öğelerinin kimliklerini döndürür.
    $names = @(Get-AppxPackage -AllUsers -ErrorAction SilentlyContinue | ForEach-Object { $_.Name })
    foreach ($c in Get-Catalog) {
        $yes = @($c.Appx | Where-Object { $names -contains $_ }).Count -gt 0
        switch ($c.Id) {
            'Edge' { $yes = [bool](Get-EdgeRoot) }
            'OneDrive' { $yes = (Test-Path -LiteralPath "$env:LOCALAPPDATA\Microsoft\OneDrive\OneDrive.exe") -or (Test-Path -LiteralPath "$env:ProgramFiles\Microsoft OneDrive\OneDrive.exe") }
            'Recall' { $yes = "$((Get-WindowsOptionalFeature -Online -FeatureName Recall -ErrorAction SilentlyContinue).State)" -eq 'Enabled' }
        }
        if ($yes) { $c.Id }
    }
}

function Test-OtherBrowser {
    foreach ($h in 'HKLM:\SOFTWARE\Clients\StartMenuInternet', 'HKCU:\Software\Clients\StartMenuInternet') {
        foreach ($k in @(Get-ChildItem -LiteralPath $h -ErrorAction SilentlyContinue)) {
            if (-not (Test-Match $k.PSChildName '^(Microsoft Edge|IEXPLORE\.EXE)')) { return $true }
        }
    }
    $false
}

function Invoke-CatalogRemoval {
    param([string[]]$Ids, [bool]$Block, [bool]$RestorePoint)
    if ($RestorePoint -and -not (New-SafetyPoint)) {
        Write-Log 'Geri yükleme noktası oluşturulamadığı için DURDURULDU, hiçbir şey silinmedi. Yine de devam etmek istersen o kutunun işaretini kaldır.'
        return
    }
    foreach ($c in @(Get-Catalog | Where-Object { $Ids -contains $_.Id })) {
        Write-Log "=== $($c.Name) ==="
        switch ($c.Id) { 'Edge' { Remove-Edge } 'OneDrive' { Remove-OneDrive } 'Recall' { Disable-Recall } }
        foreach ($a in $c.Appx) { Remove-AppxForce $a }
        if ($Block) { Set-Blocks $c.Id }
    }
    if ($Block) { Set-Blocks 'Genel' }
    Write-Log $(if ($script:Simulate) { 'Deneme bitti, hiçbir şey değiştirilmedi.' } else { 'Bitti. Bilgisayarı yeniden başlatman önerilir.' })
}

# ---------------------------------------------------------------- Tüm programlar

function Get-Programs {
    $roots = $script:UninstallRoots
    $list = @()
    $titles = @{}
    try { foreach ($a in @(Get-StartApps -ErrorAction Stop)) { $f = "$($a.AppID)".Split('!')[0]; if (-not $titles[$f]) { $titles[$f] = $a.Name } } } catch { }
    foreach ($r in $roots) {
        foreach ($k in @(Get-ChildItem -LiteralPath $r -ErrorAction SilentlyContinue)) {
            $p = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
            if (-not $p.DisplayName -or $p.SystemComponent -eq 1 -or $p.ParentKeyName) { continue }
            if (Test-Match $p.DisplayName '^Microsoft Edge( WebView2.*| Update)?$|^Microsoft OneDrive$') { continue }
            $list += [pscustomobject]@{ Name = "$($p.DisplayName)"; Title = "$($p.DisplayName)"; Location = (Get-ProgramFolder $p); Broken = (Test-BrokenUninstaller $p $k.PSChildName); Publisher = "$($p.Publisher)"; Version = "$($p.DisplayVersion)"; Kind = 'Masaüstü'
                Folder = (Get-ProgramFolder $p); Uninstall = "$($p.UninstallString)"; Quiet = "$($p.QuietUninstallString)"; Key = "$r\$($k.PSChildName)"; KeyName = $k.PSChildName
                Icon = "$($p.DisplayIcon)"; SizeKB = [long]$(if ($p.EstimatedSize) { $p.EstimatedSize } else { 0 }); Date = "$($p.InstallDate)" }
        }
    }
    foreach ($a in @(Get-AppxPackage -ErrorAction SilentlyContinue)) {
        if ($a.IsFramework -or $a.IsResourcePackage -or $a.NonRemovable -or "$($a.SignatureKind)" -eq 'System' -or (Test-Match $a.Name $script:CoreAppx)) { continue }
        # Masaüstü programının sağ tık eklentisi (WinMerge, Notepad++ gibi): ayrı program değildir, kendi kaldırıcısı onu da siler
        try { if ([IO.File]::ReadAllText("$($a.InstallLocation)\AppxManifest.xml") -match 'AllowExternalContent>\s*true') { continue } } catch { }
        $title = $titles["$($a.PackageFamilyName)"]
        $list += [pscustomobject]@{ Name = $a.Name; Title = $(if ($title) { "$title" } else { $a.Name }); Location = "$($a.InstallLocation)"; Broken = $false; Publisher = ("$($a.Publisher)" -replace '^CN=([^,]+).*$', '$1'); Version = "$($a.Version)"; Kind = 'Mağaza'
            Folder = ''; Uninstall = ''; Quiet = ''; Key = ''; KeyName = ''; Icon = ''; SizeKB = [long]0; Date = '' }
    }
    $list | Sort-Object Title
}

function Test-BrokenUninstaller {
    # Kaldırma komutu yoksa ya da gösterdiği dosya diskte yoksa kayıt bozuktur.
    param($Props, [string]$KeyName)
    $c = Get-UninstallCommand ([pscustomobject]@{ Uninstall = "$($Props.UninstallString)"; Quiet = ''; KeyName = $KeyName })
    if (-not $c) { return $true }
    if ($c.File -notmatch '^[A-Za-z]:\\') { return $false }
    -not (Test-Path -LiteralPath $c.File)
}

function Get-ProgramFolder {
    param($Props)
    $loc = Get-NormalPath $Props.InstallLocation
    if ($loc) { return $loc }
    # Kurulum klasörü yazılmamışsa yalnızca "unins000.exe" gibi açık bir kaldırıcının klasörüne güven
    $f = (Split-CommandLine "$($Props.UninstallString)").File
    if (Test-Match $f '^[a-z]:\\.+\\unins[^\\]*\.exe$') { return $f.Substring(0, $f.LastIndexOf('\')) }
    ''
}

function Get-UninstallCommand {
    param($Program)
    $u = "$($Program.Uninstall)"
    if ((Test-Match $u 'msiexec') -or (-not $u -and (Test-Match "$($Program.KeyName)" '^\{[0-9A-F-]{36}\}$'))) {
        $g = [regex]::Match("$u $($Program.KeyName)", '\{[0-9A-Fa-f-]{36}\}').Value
        if ($g) { return [pscustomobject]@{ File = 'msiexec.exe'; Args = "/x $g /qb /norestart" } }
    }
    if ($Program.Quiet) { return Split-CommandLine $Program.Quiet }
    if ($u) { return Split-CommandLine $u }
}

function Invoke-ProgramUninstall {
    param($Program, [bool]$RestorePoint)
    if ($RestorePoint -and -not (New-SafetyPoint)) { Write-Log 'Geri yükleme noktası oluşturulamadı, DURDURULDU.'; return $false }
    Write-Log "=== $($Program.Name) ==="
    if ($Program.Kind -eq 'Mağaza') { Remove-AppxForce $Program.Name; return $true }
    $cmd = Get-UninstallCommand $Program
    if (-not $cmd) { Write-Log 'Kaldırıcısı yok, doğrudan kalıntı taramasına geçiliyor.'; return $true }
    $null = Invoke-Step "Kaldırıcıyı çalıştır: $($cmd.File) $($cmd.Args)" {
        Start-AndWait $cmd.File $cmd.Args 900
        # NSIS ve Inno kaldırıcıları kendini geçici klasöre kopyalayıp ayrı işlem olarak sürer
        for ($i = 0; $i -lt 600; $i++) {
            Start-Sleep 1
            if (-not @(Get-Process -ErrorAction SilentlyContinue | Where-Object { Test-Match $_.ProcessName '^(Au_|Un_[A-Z]?|_iu.*|_unins.*)$' }).Count) { break }
        }
    }
    $true
}

function Find-Leftovers {
    param($Program, [int]$Level = 1)
    $seen = @{}
    foreach ($i in @(Find-ProgramLeftovers $Program $Level)) { $seen["$($i.Type)|$($i.Target)"] = 1; $i }
    # Kurulumu izlenmişse o sırada eklenenler de listeye girer
    foreach ($i in @(Find-TraceLeftovers $Program)) { if (-not $seen["$($i.Type)|$($i.Target)"]) { $i } }
}

function Find-ProgramLeftovers {
    # Level: 1 güvenli, 2 orta (ada göre), 3 gelişmiş (daha çok yer)
    param($Program, [int]$Level = 1)
    $f = $Program.Folder
    if ($f -and (Test-Path -LiteralPath $f)) {
        $others = @(Get-Programs | Where-Object { $_.Folder -and $_.Key -ne $Program.Key -and ((Test-Inside $_.Folder $f)) })
        if (-not (Test-SafePath $f)) { Write-Log "[KORUMA] Klasör listeye alınmadı (korunan yol): $f"; $f = '' }
        elseif ($others.Count) { Write-Log "[KORUMA] Klasörü başka program da kullanıyor ($($others[0].Name)): $f"; $f = '' }
        else { [pscustomobject]@{ Type = 'Klasör'; Target = $f; Selected = $true } }
    }
    if ($f -and (Test-SafePath $f)) {
        foreach ($s in @(Get-CimInstance Win32_Service -ErrorAction SilentlyContinue)) {
            if ($s.PathName -and (Test-Inside (Split-CommandLine $s.PathName).File $f)) { [pscustomobject]@{ Type = 'Hizmet'; Target = $s.Name; Selected = $true } }
        }
        foreach ($t in @(Get-ScheduledTask -ErrorAction SilentlyContinue)) {
            foreach ($a in @($t.Actions)) {
                if ($a.Execute -and (Test-Inside ([Environment]::ExpandEnvironmentVariables($a.Execute)) $f)) { [pscustomobject]@{ Type = 'Görev'; Target = "$($t.TaskPath)$($t.TaskName)"; Selected = $true }; break }
            }
        }
        foreach ($r in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run') {
            $k = Get-Item -LiteralPath $r -ErrorAction SilentlyContinue
            if ($k) { foreach ($n in $k.GetValueNames()) { if (Test-Inside (Split-CommandLine "$($k.GetValue($n))").File $f) { [pscustomobject]@{ Type = 'Başlangıç'; Target = "$r|$n"; Selected = $true } } } }
        }
        foreach ($s in @(Find-Shortcuts $f)) { [pscustomobject]@{ Type = 'Kısayol'; Target = $s; Selected = $true } }
    }
    if ($Program.Key -and (Test-Path -LiteralPath $Program.Key)) { [pscustomobject]@{ Type = 'Kayıt'; Target = $Program.Key; Selected = $true } }
    # Ada göre bulunanlar kişisel ayar/veri içerebilir, işaretsiz gelir
    if ($Level -ge 2 -and $Program.Kind -ne 'Mağaza') { Find-NameLeftovers $Program $Level }
}

function Remove-Leftovers {
    param($Items, [bool]$Quarantine = $true, [string]$ProgramName = '')
    # Hizmetler önce durur, klasörler en son gider
    $order = 'Hizmet', 'Görev', 'Başlangıç', 'Kısayol', 'Kayıt', 'Anahtar', 'Klasör'
    foreach ($i in @($Items | Sort-Object { [array]::IndexOf($order, $_.Type) })) {
        $t = $i.Target
        switch ($i.Type) {
            'Hizmet' {
                $null = Invoke-Step "Hizmeti sil: $t" {
                    if ($t -match '[\\/"*?]') { throw 'Geçersiz hizmet adı' }
                    $key = "HKLM:\SYSTEM\CurrentControlSet\Services\$t"
                    Add-Quarantine 'Hizmet' $t (Backup-Key $key) '' $ProgramName
                    Stop-Service -Name $t -Force -ErrorAction SilentlyContinue
                    $null = & sc.exe delete "$t"; if ($LASTEXITCODE) { throw "sc.exe kodu $LASTEXITCODE" }
                }
            }
            'Görev' {
                $n = $t.LastIndexOf('\') + 1; $tp = $t.Substring(0, $n); $tn = $t.Substring($n)
                $null = Invoke-Step "Görevi sil: $t" {
                    $file = New-BackupFile 'xml'
                    [IO.File]::WriteAllText($file, (Export-ScheduledTask -TaskPath $tp -TaskName $tn -ErrorAction Stop))
                    Add-Quarantine 'Görev' $t $file '' $ProgramName
                    Unregister-ScheduledTask -TaskPath $tp -TaskName $tn -Confirm:$false -ErrorAction Stop
                }
            }
            'Başlangıç' {
                $k, $n = $t.Split('|', 2)
                if (-not (Test-RunKey $k)) { Write-Log "[KORUMA] Beklenmeyen kayıt yolu: $t"; break }
                $null = Invoke-Step "Başlangıç kaydını sil: $n" {
                    $old = (Get-Item -LiteralPath $k -ErrorAction Stop).GetValue($n, $null, 'DoNotExpandEnvironmentNames')
                    Add-Quarantine 'Başlangıç' $t '' "$old" $ProgramName
                    Remove-ItemProperty -LiteralPath $k -Name $n -ErrorAction Stop
                }
            }
            'Kısayol' {
                if (-not (Test-Match $t '\.lnk$')) { Write-Log "[KORUMA] Kısayol değil: $t"; break }
                $null = Invoke-Step "Kısayolu kaldır: $t" {
                    if (-not $Quarantine) { Remove-Item -LiteralPath $t -Force -ErrorAction Stop; return }
                    $file = New-BackupFile 'lnk'
                    Copy-Item -LiteralPath $t -Destination $file -ErrorAction Stop
                    Add-Quarantine 'Kısayol' $t $file '' $ProgramName
                    Remove-Item -LiteralPath $t -Force -ErrorAction Stop
                }
            }
            'Kayıt' {
                if (-not (Test-Match $t '\\CurrentVersion\\Uninstall\\[^\\]+$')) { Write-Log "[KORUMA] Beklenmeyen kayıt yolu: $t" }
                else { Remove-KeyWithBackup "Program listesinden sil: $t" $t $ProgramName }
            }
            'Anahtar' {
                if (-not (Test-SafeKey $t)) { Write-Log "[KORUMA] Korunan kayıt anahtarı: $t" }
                else { Remove-KeyWithBackup "Kayıt anahtarını sil: $t" $t $ProgramName }
            }
            'Klasör' { if ($Quarantine) { Move-ToQuarantine $t $ProgramName } else { Remove-FolderForce $t } }
        }
    }
    Write-Log 'Kalıntı temizliği bitti.'
}

function Remove-KeyWithBackup {
    param([string]$Text, [string]$Key, [string]$ProgramName)
    $null = Invoke-Step $Text {
        Add-Quarantine 'Anahtar' $Key (Backup-Key $Key) '' $ProgramName
        Remove-Item -LiteralPath $Key -Recurse -Force -ErrorAction Stop
    }
}

# ---------------------------------------------------------------- Karantina
# Liste HKLM'de durur: yönetici olmayan biri sahte kayıt ekleyip dosya taşıtamasın.

$script:QKey = 'HKLM:\SOFTWARE\RivaUninstaller\Karantina'

function Get-QuarantineRoot {
    # Taşıma anlık olsun diye karantina aynı sürücüde tutulur.
    param([string]$Path)
    $drive = $Path.Substring(0, 2)
    if ($drive.Equals($env:ProgramData.Substring(0, 2), 'OrdinalIgnoreCase')) { "$env:ProgramData\RivaUninstaller\Karantina" } else { "$drive\RivaKarantina" }
}

function New-QuarantineRoot {
    param([string]$Path)
    $root = Get-QuarantineRoot $Path
    if (-not (Test-Path -LiteralPath $root)) { $null = New-Item -ItemType Directory -Path $root -Force -ErrorAction Stop }
    $null = & icacls.exe $root /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' 2>&1
    if ($LASTEXITCODE) { throw 'Karantina klasörü korunamadı' }
    $root
}

function New-BackupFile {
    param([string]$Ext)
    '{0}\{1}.{2}' -f (New-QuarantineRoot $env:ProgramData), [guid]::NewGuid().ToString('N'), $Ext
}

function Add-Quarantine {
    param([string]$Type, [string]$Original, [string]$Stored, [string]$Data, [string]$ProgramName)
    $k = "$script:QKey\$([guid]::NewGuid().ToString('N'))"
    $null = New-Item -Path $k -Force -ErrorAction Stop
    $v = @{ Type = $Type; Original = $Original; Stored = $Stored; Data = $Data; Program = $ProgramName; Date = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss') }
    foreach ($n in $v.Keys) { $null = New-ItemProperty -LiteralPath $k -Name $n -Value "$($v[$n])" -PropertyType String -Force -ErrorAction Stop }
}

function Move-ToQuarantine {
    param([string]$Path, [string]$ProgramName)
    $Path = Get-NormalPath $Path
    if (-not (Test-RemovableFolder $Path)) { return }
    Stop-FolderProcesses $Path
    $null = Invoke-Step "Karantinaya al: $Path" {
        $dest = "$(New-QuarantineRoot $Path)\$([guid]::NewGuid().ToString('N'))"
        try { [IO.Directory]::Move($Path, $dest) }
        catch {
            Write-Log '  İlk deneme olmadı, sahiplik alınıyor...'
            $null = & takeown.exe /a /f $Path 2>&1
            $null = & icacls.exe $Path /grant '*S-1-5-32-544:F' /c /q 2>&1
            Start-Sleep 1
            try { [IO.Directory]::Move($Path, $dest) } catch { throw "Klasör kullanımda. Bilgisayarı yeniden başlatıp tekrar dene. ($($_.Exception.Message))" }
        }
        try { Add-Quarantine 'Klasör' $Path $dest '' $ProgramName } catch { [IO.Directory]::Move($dest, $Path); throw }
    }
}

function Get-QuarantineEntry {
    param([string]$Id)
    if ($Id -notmatch '^[0-9a-f]{32}$') { return }
    $p = Get-ItemProperty -LiteralPath "$script:QKey\$Id" -ErrorAction SilentlyContinue
    if ($p) { [pscustomobject]@{ Id = $Id; Type = $p.Type; Original = $p.Original; Stored = $p.Stored; Data = $p.Data; Program = $p.Program; Date = $p.Date } }
}

function Get-Quarantine {
    foreach ($k in @(Get-ChildItem -LiteralPath $script:QKey -ErrorAction SilentlyContinue)) {
        $e = Get-QuarantineEntry $k.PSChildName
        if (-not $e) { continue }
        $bytes = [long]0
        if ($e.Stored -and (Test-Path -LiteralPath $e.Stored)) { $bytes = [long](@($(if ($e.Type -eq 'Klasör') { Get-TreeItems $e.Stored } else { Get-Item -LiteralPath $e.Stored -Force }) | Where-Object { -not $_.PSIsContainer }) | Measure-Object Length -Sum).Sum }
        $e | Add-Member Bytes $bytes -PassThru
    }
}

function Test-StoredPath {
    param([string]$Stored)
    $s = Get-NormalPath $Stored
    ($s -match '\\[0-9a-f]{32}(\.(reg|xml|lnk))?$') -and (Test-Inside $s (Get-QuarantineRoot $s)) -and $s -notmatch '\\\.\.'
}

function Restore-Quarantine {
    param([string[]]$Ids)
    foreach ($id in $Ids) {
        $e = Get-QuarantineEntry $id
        if (-not $e) { continue }
        $null = Invoke-Step "Geri yükle: $($e.Original)" {
            if ($e.Stored -and (-not (Test-StoredPath $e.Stored) -or -not (Test-Path -LiteralPath $e.Stored))) { throw 'Saklanan kopya bulunamadı' }
            switch ($e.Type) {
                'Klasör' {
                    if (Test-Path -LiteralPath $e.Original) { throw 'Aynı yerde yeni bir klasör var, üzerine yazılmadı' }
                    $parent = $e.Original.Substring(0, $e.Original.LastIndexOf('\'))
                    if (-not (Test-Path -LiteralPath $parent)) { $null = New-Item -ItemType Directory -Path $parent -Force -ErrorAction Stop }
                    [IO.Directory]::Move($e.Stored, $e.Original)
                }
                'Kısayol' {
                    if (Test-Path -LiteralPath $e.Original) { throw 'Aynı yerde bir kısayol var' }
                    Copy-Item -LiteralPath $e.Stored -Destination $e.Original -ErrorAction Stop
                    Remove-Item -LiteralPath $e.Stored -Force -ErrorAction SilentlyContinue
                }
                'Görev' {
                    $n = $e.Original.LastIndexOf('\') + 1
                    $null = Register-ScheduledTask -TaskPath $e.Original.Substring(0, $n) -TaskName $e.Original.Substring($n) -Xml ([IO.File]::ReadAllText($e.Stored)) -ErrorAction Stop
                    Remove-Item -LiteralPath $e.Stored -Force -ErrorAction SilentlyContinue
                }
                'Başlangıç' {
                    $k, $n = $e.Original.Split('|', 2)
                    if (-not (Test-RunKey $k)) { throw 'Beklenmeyen kayıt yolu' }
                    $null = New-ItemProperty -LiteralPath $k -Name $n -Value $e.Data -PropertyType $(if ($e.Data -match '%') { 'ExpandString' } else { 'String' }) -Force -ErrorAction Stop
                }
                default {
                    $null = & reg.exe import $e.Stored 2>&1
                    if ($LASTEXITCODE) { throw "reg.exe kodu $LASTEXITCODE" }
                    Remove-Item -LiteralPath $e.Stored -Force -ErrorAction SilentlyContinue
                    if ($e.Type -eq 'Hizmet') { Write-Log '  Hizmet, bilgisayar yeniden başlatılınca geri gelir.' }
                }
            }
            Remove-Item -LiteralPath "$script:QKey\$id" -Recurse -Force -ErrorAction Stop
        }
    }
}

function Clear-Quarantine {
    param([string[]]$Ids)
    foreach ($id in $Ids) {
        $e = Get-QuarantineEntry $id
        if (-not $e) { continue }
        if ($e.Stored -and (Test-Path -LiteralPath $e.Stored)) {
            if (-not (Test-StoredPath $e.Stored)) { Write-Log "[KORUMA] Karantina dışı yol: $($e.Stored)"; continue }
            if ($e.Type -eq 'Klasör') { Remove-FolderForce $e.Stored }
            else { $null = Invoke-Step "Yedeği sil: $($e.Original)" { Remove-Item -LiteralPath $e.Stored -Force -ErrorAction Stop } }
            if (-not $script:Simulate -and (Test-Path -LiteralPath $e.Stored)) { continue }
        }
        $null = Invoke-Step "Karantinadan çıkar: $($e.Original)" { Remove-Item -LiteralPath "$script:QKey\$id" -Recurse -Force -ErrorAction Stop }
    }
}

function Test-RunKey {
    param([string]$Key)
    Test-Match $Key '^HK(LM|CU):\\SOFTWARE\\(WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\Run$'
}

# ---------------------------------------------------------------- Ada göre kalıntı arama

$script:GenericNames = '^(microsoft.*|windows.*|common.*|program.*|packages|temp|classes|policies|clients|wow6432node|odbc|registeredapplications|google|adobe|intel|nvidia.*|amd|apple.*|mozilla|oracle|java.*|python.*|update.*|setup|install.*|app|apps|data|cache|default|system.*|drivers?|users?|public|desktop|documents|downloads|connect.*|history|assembly|virtualstore|\.net.*|dotnet)$'

function Get-CleanName {
    # "7-Zip 23.01 (x64)" -> "7-Zip"
    param([string]$Name)
    $o = [Text.RegularExpressions.RegexOptions]'IgnoreCase, CultureInvariant'
    $n = [regex]::Replace("$Name", '\([^)]*\)|\[[^\]]*\]|[\u00AE\u2122\u00A9]', ' ', $o)
    $n = [regex]::Replace($n, '\b(version|sürüm|x64|x86|64-bit|32-bit)\b', ' ', $o)
    $n = [regex]::Replace($n, '\s+v?\d+(\.\d+)*[a-z]?\s*$', '', $o)
    [regex]::Replace($n, '\s+', ' ').Trim(' ', '-', ',', '.')
}

function Get-CleanVendor {
    param([string]$Name)
    $o = [Text.RegularExpressions.RegexOptions]'IgnoreCase, CultureInvariant'
    $n = [regex]::Replace("$Name", '[,.]?\s+(inc|llc|ltd|gmbh|corp|corporation|limited|s\.?r\.?o|a\.?ş|co|company|bv|ab|sa|software foundation)\b\.?', '', $o)
    $n.Trim(' ', ',', '.')
}

function Test-GoodName {
    param([string]$Name)
    $Name.Length -ge 3 -and $Name -notmatch '[\\/:*?"<>|\[\]]' -and -not (Test-Match $Name $script:GenericNames)
}

function Test-SafeKey {
    # Yalnızca Software\Ad, Software\Firma\Ad ve App Paths\x.exe biçimindeki anahtarlar silinebilir.
    param([string]$Key)
    if (Test-Match $Key '^HKLM:\\SOFTWARE\\(WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\App Paths\\[^\\]+\.exe$') { return $true }
    $m = [regex]::Match($Key, '^HK(?:LM|CU):\\SOFTWARE\\(?:WOW6432Node\\)?([^\\]+)(?:\\([^\\]+))?$', 'IgnoreCase, CultureInvariant')
    if (-not $m.Success) { return $false }
    $a = $m.Groups[1].Value; $b = $m.Groups[2].Value
    if (Test-Match $a '^(microsoft.*|windows.*|classes|policies|clients|wow6432node|odbc|registeredapplications|intel|zorlakaldir|riva.*)$') { return $false }
    if ($b) { return (Test-GoodName $b) }
    Test-GoodName $a
}

function Backup-Key {
    param([string]$Key)
    $file = New-BackupFile 'reg'
    $null = & reg.exe export ($Key -replace '^(HKLM|HKCU):', '$1') $file /y 2>&1
    if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $file)) { throw 'Kayıt yedeği alınamadı, silinmedi' }
    $file
}

function Find-NameLeftovers {
    param($Program, [int]$Level)
    $clean = Get-CleanName $Program.Name
    $twins = @(Get-Programs | Where-Object { $_.Key -ne $Program.Key -and (Get-CleanName $_.Name).Equals($clean, 'OrdinalIgnoreCase') })
    if ($twins.Count) { Write-Log "[KORUMA] Aynı adlı başka sürüm kurulu ($($twins[0].Name)); ada göre arama atlandı."; return }
    $names = @($clean, $Program.Name)
    if ($Level -ge 3 -and $Program.Folder) { $names += $Program.Folder.Substring($Program.Folder.LastIndexOf('\') + 1) }
    $names = @($names | Where-Object { Test-GoodName $_ } | Select-Object -Unique)
    if (-not $names.Count) { return }
    $vendor = Get-CleanVendor $Program.Publisher
    $hasVendor = $vendor.Length -ge 3 -and $vendor -notmatch '[\\/:*?"<>|\[\]]' -and -not (Test-Match $vendor '^microsoft')

    $bases = @($env:APPDATA, $env:LOCALAPPDATA, $env:ProgramData)
    if ($Level -ge 3) { $bases += "$env:LOCALAPPDATA\Programs", "$($env:LOCALAPPDATA)Low", $env:ProgramFiles, ${env:ProgramFiles(x86)} }
    $seen = @{}
    foreach ($b in $bases) {
        if (-not $b) { continue }
        foreach ($n in $names) {
            $c = @("$b\$n"); if ($hasVendor) { $c += "$b\$vendor\$n" }
            foreach ($d in $c) {
                if ($seen[$d] -or (Test-Inside $d $Program.Folder)) { continue }
                $seen[$d] = 1
                if ((Test-Path -LiteralPath $d -PathType Container) -and (Test-SafePath $d)) { [pscustomobject]@{ Type = 'Klasör'; Target = $d; Selected = $false } }
            }
        }
    }
    foreach ($h in 'HKCU:\Software', 'HKLM:\SOFTWARE', 'HKLM:\SOFTWARE\WOW6432Node') {
        foreach ($n in $names) {
            $c = @("$h\$n"); if ($hasVendor) { $c += "$h\$vendor\$n" }
            foreach ($k in $c) {
                if ($seen[$k]) { continue }; $seen[$k] = 1
                if ((Test-SafeKey $k) -and (Test-Path -LiteralPath $k)) { [pscustomobject]@{ Type = 'Anahtar'; Target = $k; Selected = $false } }
            }
        }
    }
    if ($Level -ge 3 -and $Program.Folder -and (Test-SafePath $Program.Folder)) {
        foreach ($h in 'HKLM:\SOFTWARE', 'HKLM:\SOFTWARE\WOW6432Node') {
            foreach ($k in @(Get-ChildItem -LiteralPath "$h\Microsoft\Windows\CurrentVersion\App Paths" -ErrorAction SilentlyContinue)) {
                if (Test-Inside "$($k.GetValue(''))" $Program.Folder) { [pscustomobject]@{ Type = 'Anahtar'; Target = "$h\Microsoft\Windows\CurrentVersion\App Paths\$($k.PSChildName)"; Selected = $true } }
            }
        }
    }
}

function Test-StillInstalled {
    param($Program)
    [bool]($Program.Key -and (Test-Path -LiteralPath $Program.Key))
}

# ---------------------------------------------------------------- Kurulum takibi
# Kurulumdan önce ve sonra yalnızca adlar listelenir; fark, programın bıraktığı izdir. Dosya içeriği okunmaz.

$script:TraceDir = "$env:ProgramData\RivaUninstaller\Izler"
$script:UninstallRoots = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'

function Get-SystemMap {
    $map = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $dirs = { param($d) try { [IO.Directory]::GetDirectories($d) } catch { } }
    foreach ($b in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramData, $env:APPDATA, $env:LOCALAPPDATA, "$env:LOCALAPPDATA\Programs", "$($env:LOCALAPPDATA)Low")) {
        if (-not $b) { continue }
        foreach ($d in @(& $dirs $b)) {
            if (Test-Match $d '\\(Temp|Packages|Microsoft|WindowsApps|RivaUninstaller|Package Cache|CrashDumps)$') { continue }
            $null = $map.Add("Klasör|$d")
            foreach ($x in @(& $dirs $d)) { $null = $map.Add("Klasör|$x") }
        }
    }
    foreach ($h in 'HKCU:\Software', 'HKLM:\SOFTWARE', 'HKLM:\SOFTWARE\WOW6432Node') {
        $k = Get-Item -LiteralPath $h -ErrorAction SilentlyContinue
        if (-not $k) { continue }
        foreach ($n in $k.GetSubKeyNames()) {
            if (Test-Match $n '^(microsoft.*|windows.*|classes|policies|clients|wow6432node|registeredapplications|riva.*)$') { continue }
            $null = $map.Add("Anahtar|$h\$n")
            try { $c = $k.OpenSubKey($n); if ($c) { foreach ($m in $c.GetSubKeyNames()) { $null = $map.Add("Anahtar|$h\$n\$m") }; $c.Close() } } catch { }
        }
    }
    foreach ($h in $script:UninstallRoots) { $k = Get-Item -LiteralPath $h -ErrorAction SilentlyContinue; if ($k) { foreach ($n in $k.GetSubKeyNames()) { $null = $map.Add("Kayıt|$h\$n") } } }
    foreach ($n in (Get-Item -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Services').GetSubKeyNames()) { $null = $map.Add("Hizmet|$n") }
    foreach ($t in @(Get-ScheduledTask -ErrorAction SilentlyContinue)) { if (-not (Test-Match $t.TaskPath '^\\(Microsoft|Riva)\\')) { $null = $map.Add("Görev|$($t.TaskPath)$($t.TaskName)") } }
    foreach ($h in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run') {
        $k = Get-Item -LiteralPath $h -ErrorAction SilentlyContinue; if ($k) { foreach ($n in $k.GetValueNames()) { if ($n) { $null = $map.Add("Başlangıç|$h|$n") } } }
    }
    foreach ($d in @("$env:ProgramData\Microsoft\Windows\Start Menu", "$env:APPDATA\Microsoft\Windows\Start Menu", "$env:PUBLIC\Desktop", [Environment]::GetFolderPath('Desktop'))) {
        if ($d) { foreach ($l in @(Get-ChildItem -LiteralPath $d -Filter *.lnk -Recurse -Force -ErrorAction SilentlyContinue)) { $null = $map.Add("Kısayol|$($l.FullName)") } }
    }
    , $map
}

function Start-InstallTrace {
    # File boşsa kurulumu kullanıcı kendi başlatır.
    param([string]$File = '')
    if ($File -and -not ((Test-Match $File '^[a-z]:\\.+\.(exe|msi)$') -and (Test-Path -LiteralPath $File -PathType Leaf))) { throw 'Kurulum dosyası bulunamadı' }
    Invoke-Step 'Kurulum takibini başlat' {
        if (-not (Test-Path -LiteralPath $script:TraceDir)) { $null = New-Item -ItemType Directory -Path $script:TraceDir -Force -ErrorAction Stop }
        $map = Get-SystemMap
        $lines = @($File, (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss')) + @($map)
        [IO.File]::WriteAllLines("$script:TraceDir\bekleyen.txt", [string[]]$lines)
        try {
            if (Test-Match $File '\.msi$') { Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$File`"" -ErrorAction Stop }
            elseif ($File) { Start-Process -FilePath $File -WorkingDirectory ([IO.Path]::GetDirectoryName($File)) -ErrorAction Stop }
        } catch { Remove-Item -LiteralPath "$script:TraceDir\bekleyen.txt" -Force; throw }
    }
}

function Complete-InstallTrace {
    $wait = "$script:TraceDir\bekleyen.txt"
    if (-not (Test-Path -LiteralPath $wait)) { throw 'Süren bir kurulum takibi yok' }
    $lines = [IO.File]::ReadAllLines($wait)
    $new = Get-SystemMap; $new.ExceptWith([string[]]@($lines | Select-Object -Skip 2))
    $items = @(foreach ($i in $new) {
        $type, $target = $i.Split('|', 2)
        if ($type -eq 'Klasör') { if ($new.Contains("Klasör|$($target.Substring(0, $target.LastIndexOf('\')))") -or -not (Test-SafePath $target)) { continue } }
        if ($type -eq 'Anahtar') {
            # Firma anahtarı yerine programın kendi anahtarı tutulur; firmanın başka programı silinmesin
            if (@($new | Where-Object { $_.StartsWith("$i\", 'OrdinalIgnoreCase') }).Count -or -not (Test-SafeKey $target)) { continue }
        }
        [pscustomobject]@{ Type = $type; Target = $target }
    })
    $keys = @($items | Where-Object { $_.Type -eq 'Kayıt' } | ForEach-Object { $_.Target })
    $prog = @(Get-Programs | Where-Object { $keys -contains $_.Key } | Sort-Object { [int](Test-Match $_.Name 'redistributable|runtime|webview2|\.net|update|maintenance') }, @{ Expression = 'SizeKB'; Descending = $true })[0]
    $name = if ($prog) { $prog.Name } elseif ($lines[0]) { [IO.Path]::GetFileNameWithoutExtension($lines[0]) } else { '' }
    $id = [guid]::NewGuid().ToString('N')
    if ($items.Count) {
        $data = [pscustomobject]@{ Program = $name; Key = "$($prog.Key)"; Date = $lines[1]; Items = $items }
        [IO.File]::WriteAllText("$script:TraceDir\$id.json", (ConvertTo-Json $data -Depth 4 -Compress))
    }
    if ($items.Count) { Remove-Item -LiteralPath $wait -Force -ErrorAction Stop }   # boşsa kurulum bitmemiştir, takip sürer
    Write-Log "Kurulum takibi bitti: $name, $($items.Count) iz"
    [pscustomobject]@{ Id = $id; Program = $name; Count = $items.Count; Items = $items }
}

function Read-InstallTrace {
    param([string]$Id)
    if ($Id -notmatch '^[0-9a-f]{32}$') { return }
    try { $t = ConvertFrom-Json ([IO.File]::ReadAllText("$script:TraceDir\$Id.json")) } catch { return }
    [pscustomobject]@{ Id = $Id; Program = "$($t.Program)"; Key = "$($t.Key)"; Date = "$($t.Date)"; Items = @($t.Items) }
}

function Test-TraceItem {
    # İz hâlâ yerinde mi?
    param($Item)
    $t = "$($Item.Target)"
    switch ($Item.Type) {
        'Hizmet' { return ($t -notmatch '[\\/"*?]') -and (Test-Path -LiteralPath "HKLM:\SYSTEM\CurrentControlSet\Services\$t") }
        'Görev' { $n = $t.LastIndexOf('\') + 1; return @(Get-ScheduledTask -TaskPath $t.Substring(0, $n) -TaskName $t.Substring($n) -ErrorAction SilentlyContinue).Count -gt 0 }
        'Başlangıç' { $k, $n = $t.Split('|', 2); $r = Get-Item -LiteralPath $k -ErrorAction SilentlyContinue; return (Test-RunKey $k) -and $r -and ($r.GetValueNames() -contains $n) }
    }
    [bool]($t -and (Test-Path -LiteralPath $t))
}

function Get-InstallTraces {
    $wait = "$script:TraceDir\bekleyen.txt"
    if (Test-Path -LiteralPath $wait) { $l = @([IO.File]::ReadLines($wait) | Select-Object -First 2); [pscustomobject]@{ Id = 'bekleyen'; Program = $(if ($l[0]) { [IO.Path]::GetFileName($l[0]) } else { '' }); Key = ''; Date = $l[1]; Count = 0; Items = @(); Left = 0; Installed = $false } }
    foreach ($f in @(Get-ChildItem -LiteralPath $script:TraceDir -Filter *.json -ErrorAction SilentlyContinue)) {
        $t = Read-InstallTrace $f.BaseName
        if ($t) { [pscustomobject]@{ Id = $t.Id; Program = $t.Program; Key = $t.Key; Date = $t.Date; Count = $t.Items.Count; Items = $t.Items; Left = @($t.Items | Where-Object { Test-TraceItem $_ }).Count; Installed = [bool]($t.Key -and (Test-Path -LiteralPath $t.Key)) } }
    }
}

function Remove-InstallTrace {
    param([string]$Id)
    if ($Id -ne 'bekleyen' -and $Id -notmatch '^[0-9a-f]{32}$') { throw 'Geçersiz kayıt' }
    Invoke-Step 'Kurulum kaydını sil' { Remove-Item -LiteralPath "$script:TraceDir\$Id.$(if ($Id -eq 'bekleyen') { 'txt' } else { 'json' })" -Force -ErrorAction Stop }
}

function Find-TraceLeftovers {
    param($Program)
    $all = @(Get-ChildItem -LiteralPath $script:TraceDir -Filter *.json -ErrorAction SilentlyContinue | ForEach-Object { Read-InstallTrace $_.BaseName } | Where-Object { ($Program.Trace -and $_.Id -eq $Program.Trace) -or ($Program.Key -and $_.Key -eq $Program.Key) })
    if (-not $all.Count) { return }
    $others = @(Get-Programs | Where-Object { $_.Folder -and $_.Key -ne $Program.Key })
    foreach ($i in @($all | ForEach-Object { $_.Items })) {
        # Aynı kurulumun eklediği başka programların kaydına dokunulmaz
        if ($i.Type -eq 'Kayıt' -or -not (Test-TraceItem $i)) { continue }
        $on = $false
        if ($i.Type -eq 'Klasör') {
            if (-not (Test-SafePath $i.Target)) { continue }
            $o = @($others | Where-Object { Test-Inside $_.Folder $i.Target })
            if ($o.Count) { Write-Log "[KORUMA] Klasörü başka program da kullanıyor ($($o[0].Name)): $($i.Target)"; continue }
            $on = (Test-Inside $i.Target $env:ProgramFiles) -or (Test-Inside $i.Target ${env:ProgramFiles(x86)})
        }
        if ($i.Type -eq 'Anahtar' -and -not (Test-SafeKey $i.Target)) { continue }
        [pscustomobject]@{ Type = $i.Type; Target = $i.Target; Selected = $on; Traced = $true }
    }
}

# ---------------------------------------------------------------- Hatırlatma

function Set-Reminder {
    param([bool]$Enabled, [string]$Exe)
    $task = @{ TaskPath = '\Riva\'; TaskName = 'Hatirlatma' }
    if (-not $Enabled) {
        return (Invoke-Step 'Hatırlatmayı kapat' { if (Get-ScheduledTask @task -ErrorAction SilentlyContinue) { Unregister-ScheduledTask @task -Confirm:$false -ErrorAction Stop } })
    }
    Invoke-Step 'Hatırlatmayı aç' {
        $a = New-ScheduledTaskAction -Execute $Exe -Argument '--hatirlat'
        $t = New-ScheduledTaskTrigger -Weekly -WeeksInterval 4 -DaysOfWeek Saturday -At '11:00'
        $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
        $p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Highest
        $null = Register-ScheduledTask @task -Action $a -Trigger $t -Settings $s -Principal $p -Force -ErrorAction Stop
    }
}

# ---------------------------------------------------------------- Başlangıç programları

function Get-Autoruns {
    $cv = 'Microsoft\Windows\CurrentVersion'
    $rows = @(
        ,@("HKCU:\Software\$cv\Run", "HKCU:\Software\$cv\Explorer\StartupApproved\Run", 'Kullanıcı')
        ,@("HKLM:\SOFTWARE\$cv\Run", "HKLM:\SOFTWARE\$cv\Explorer\StartupApproved\Run", 'Tüm kullanıcılar')
        ,@("HKLM:\SOFTWARE\WOW6432Node\$cv\Run", "HKLM:\SOFTWARE\$cv\Explorer\StartupApproved\Run32", 'Tüm kullanıcılar (32 bit)')
    )
    foreach ($r in $rows) {
        $k = Get-Item -LiteralPath $r[0] -ErrorAction SilentlyContinue
        if (-not $k) { continue }
        foreach ($n in @($k.GetValueNames() | Where-Object { $_ })) {
            [pscustomobject]@{ Name = $n; Command = "$($k.GetValue($n))"; Source = $r[2]; Approved = $r[1]; Enabled = (Test-AutorunEnabled $r[1] $n) }
        }
    }
    $folders = @(
        ,@("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup", "HKCU:\Software\$cv\Explorer\StartupApproved\StartupFolder", 'Başlangıç klasörü')
        ,@("$env:ProgramData\Microsoft\Windows\Start Menu\Programs\Startup", "HKLM:\SOFTWARE\$cv\Explorer\StartupApproved\StartupFolder", 'Ortak başlangıç klasörü')
    )
    foreach ($f in $folders) {
        foreach ($i in @(Get-ChildItem -LiteralPath $f[0] -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' })) {
            [pscustomobject]@{ Name = $i.Name; Command = $i.FullName; Source = $f[2]; Approved = $f[1]; Enabled = (Test-AutorunEnabled $f[1] $i.Name) }
        }
    }
}

function Test-AutorunEnabled {
    param([string]$Key, [string]$Name)
    $k = Get-Item -LiteralPath $Key -ErrorAction SilentlyContinue
    $v = if ($k) { $k.GetValue($Name) }
    # Görev Yöneticisi ile aynı kayıt: ilk baytın tek olması "devre dışı" demektir
    -not ($v -is [byte[]] -and $v.Length -and ($v[0] -band 1))
}

function Set-Autorun {
    param([string]$Approved, [string]$Name, [bool]$Enabled)
    Invoke-Step "Başlangıçta $(if ($Enabled) { 'AÇ' } else { 'KAPAT' }): $Name" {
        [byte[]]$v = New-Object byte[] 12
        if ($Enabled) { $v[0] = 2 } else { $v[0] = 3; [BitConverter]::GetBytes((Get-Date).ToFileTimeUtc()).CopyTo($v, 4) }
        if (-not (Test-Path -LiteralPath $Approved)) { $null = New-Item -Path $Approved -Force -ErrorAction Stop }
        $null = New-ItemProperty -LiteralPath $Approved -Name $Name -Value $v -PropertyType Binary -Force -ErrorAction Stop
    }
}

# ---------------------------------------------------------------- Gereksiz dosyalar

function Get-JunkPlaces {
    @(
        [pscustomobject]@{ Id = 'Temp'; Name = 'Geçici dosyalar'; Desc = 'Son 24 saatte değişenlere dokunulmaz.'; Paths = @("$env:LOCALAPPDATA\Temp"); Selected = $true }
        [pscustomobject]@{ Id = 'WinTemp'; Name = 'Windows geçici dosyaları'; Desc = 'Son 24 saatte değişenlere dokunulmaz.'; Paths = @("$env:SystemRoot\Temp"); Selected = $true }
        [pscustomobject]@{ Id = 'Crash'; Name = 'Çökme kayıtları'; Desc = 'Program çökme dökümleri ve hata raporları.'; Paths = @("$env:LOCALAPPDATA\CrashDumps", "$env:LOCALAPPDATA\Microsoft\Windows\WER\ReportArchive", "$env:ProgramData\Microsoft\Windows\WER\ReportArchive"); Selected = $true }
    )
}

function Get-JunkFiles {
    param([string[]]$Paths)
    $limit = (Get-Date).AddHours(-24)
    foreach ($p in $Paths) {
        $root = Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
        if (-not $root -or ($root.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
        Get-TreeItems $p | Where-Object { -not $_.PSIsContainer -and $_.LastWriteTime -lt $limit -and $_.CreationTime -lt $limit }
    }
}

function Find-Junk {
    foreach ($j in Get-JunkPlaces) {
        $files = @(Get-JunkFiles $j.Paths)
        [pscustomobject]@{ Id = $j.Id; Name = $j.Name; Desc = $j.Desc; Selected = $j.Selected; Count = $files.Count; Bytes = [long]($files | Measure-Object Length -Sum).Sum }
    }
}

function Clear-Junk {
    param([string[]]$Ids)
    foreach ($j in @(Get-JunkPlaces | Where-Object { $Ids -contains $_.Id })) {
        $files = @(Get-JunkFiles $j.Paths); $bytes = [long]0; $busy = 0
        if ($script:Simulate) { Write-Log "[DENEME] $($j.Name): $($files.Count) dosya silinirdi"; continue }
        foreach ($f in $files) {
            $size = $f.Length
            try { [IO.File]::Delete($f.FullName); $bytes += $size } catch { $busy++ }
        }
        Write-Log ('[TAMAM] {0}: {1:N1} MB silindi, {2} dosya kullanımda olduğu için bırakıldı' -f $j.Name, ($bytes / 1MB), $busy)
    }
}

Export-ModuleMember -Function *
