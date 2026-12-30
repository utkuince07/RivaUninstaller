package com.riva.uninstaller;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.media.ThumbnailUtils;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.storage.StorageManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import android.util.Size;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Gömülü arayüzü gösterir ve isteklerini karşılar. İstek {id, cmd, args}; yanıt {id, ok, data|error}. */
public final class MainActivity extends Activity {
    private static final int DELETE = 1, FILES = 2;
    private final ExecutorService work = Executors.newFixedThreadPool(3), net = Executors.newSingleThreadExecutor();
    private WebView web;
    private Apps apps;
    private BigFiles big;
    private JSONArray releases = new JSONArray();
    private final Object removed = new Object();
    private long deleteId = -1;
    private String deletePkg;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        apps = new Apps(this);
        Updater.ui = this;
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(5, 59, 52));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setTextZoom(100); s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }   // yalnızca gömülü sayfa
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/app.html");
        setContentView(web);
    }

    @Override protected void onDestroy() { if (Updater.ui == this) Updater.ui = null; work.shutdown(); net.shutdown(); web.destroy(); super.onDestroy(); }
    @Override protected void onResume() { super.onResume(); event("resume", null); }
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); event("system", dark()); }
    @Override public void onBackPressed() { web.evaluateJavascript("rivaBack()", r -> { if (!"true".equals(r)) finish(); }); }

    private boolean dark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }

    private void send(JSONObject o) {
        String js = "window.rivaMsg&&rivaMsg(" + o.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
    }

    void event(String name, Object data) { try { send(new JSONObject().put("event", name).put("data", data == null ? JSONObject.NULL : data)); } catch (JSONException e) { throw new IllegalStateException(e); } }

    private void answer(long id, Object data, String error) {
        try { send(new JSONObject().put("id", id).put("ok", error == null).put(error == null ? "data" : "error", error == null ? data == null ? JSONObject.NULL : data : error)); }
        catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private boolean files() {
        return Build.VERSION.SDK_INT >= 30 ? Environment.isExternalStorageManager() : checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private void open(Intent... tries) {
        runOnUiThread(() -> {
            for (Intent i : tries) try { startActivity(i); return; } catch (ActivityNotFoundException | SecurityException e) { Log.w("Riva", "açılamadı: " + i); }
        });
    }

    private final class Bridge {
        /** Ayarda seçilen dil; ilk açılışta telefonun dili. Önceki sürümden gelenler Türkçe devam eder. */
        @JavascriptInterface public String lang() {
            String s = getPreferences(MODE_PRIVATE).getString("ayar", "");
            return (s.isEmpty() ? java.util.Locale.getDefault().getLanguage().equals("tr") : !s.contains("\"lang\":\"en\"")) ? "tr" : "en";
        }
        @JavascriptInterface public void post(String json) {
            try {
                JSONObject m = new JSONObject(json), a = m.has("args") ? m.getJSONObject("args") : new JSONObject();
                long id = m.getLong("id"); String cmd = m.getString("cmd");
                (cmd.startsWith("update") ? net : work).execute(() -> {
                    try { Object r = run(id, cmd, a); if (r != this) answer(id, r, null); }
                    catch (Exception e) { Log.w("Riva", cmd, e); answer(id, null, e.getMessage() == null ? e.toString() : e.getMessage()); }
                });
            } catch (JSONException e) { Log.w("Riva", e); }
        }

        /** this dönerse yanıt sonra verilir. */
        private Object run(long id, String cmd, JSONObject a) throws Exception {
            String pkg = a.optString("pkg");
            switch (cmd) {
                case "about": return new JSONObject().put("version", BuildInfo.VERSION).put("dark", dark()).put("sdk", Build.VERSION.SDK_INT);
                case "perms": return new JSONObject().put("usage", apps.usageAllowed()).put("files", files());
                case "apps": return apps.list();
                case "icons": return apps.icons(a.getJSONArray("pkgs"));
                case "usage": return apps.usage();
                case "disk": return apps.disk();
                case "uninstall":
                    if (pkg.equals(getPackageName())) throw new IllegalArgumentException("Riva kendini kaldıramaz");
                    runOnUiThread(() -> {
                        if (deleteId >= 0) { answer(id, null, "Önce açık olan kaldırma penceresini bitir"); return; }
                        try {
                            deleteId = id; deletePkg = pkg;
                            startActivityForResult(new Intent(Intent.ACTION_DELETE, Apps.uri(pkg)).putExtra(Intent.EXTRA_RETURN_RESULT, true), DELETE);
                        } catch (ActivityNotFoundException e) { deleteId = -1; answer(id, null, "Bu telefonda kaldırma penceresi açılamadı"); }
                    });
                    return this;
                case "shizuku": return Shell.state(MainActivity.this);
                case "shizukuAllow": Shell.ask(); return Shell.state(MainActivity.this);
                case "shizukuApp": {
                    Intent i = getPackageManager().getLaunchIntentForPackage(Shell.APP);
                    if (i != null) open(i); else open(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + Shell.APP)), new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + Shell.APP)));
                    return true;
                }
                case "restart":   // Android 17'de Shizuku, kendisi başlamadan önce açılmış uygulamalara bağlanmıyor
                    runOnUiThread(() -> { startActivity(Intent.makeRestartActivityTask(getComponentName())); Runtime.getRuntime().exit(0); });
                    return this;
                case "developer": open(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS), new Intent(Settings.ACTION_DEVICE_INFO_SETTINGS)); return true;
                case "sysRemove":
                    if (!apps.removable(pkg)) throw new IllegalArgumentException("Bu uygulama telefonun çalışması için gerekli olabilir, kaldırılmadı");
                    synchronized (removed) { keepRemoved(pkg, true); }   // kaldırma yarıda kesilse bile geri getirilebilsin
                    Shell.remove(MainActivity.this, pkg);
                    if (apps.installed(pkg)) Shell.remove(MainActivity.this, pkg);   // ilk seferde yalnızca güncellemesi kalkmış olabilir
                    if (apps.installed(pkg)) throw new IllegalStateException("Android uygulamayı kaldırmadı");
                    return true;
                case "sysRestore":
                    Shell.restore(MainActivity.this, pkg);
                    if (!apps.installed(pkg)) throw new IllegalStateException("Uygulama geri getirilemedi");
                    synchronized (removed) { keepRemoved(pkg, false); }
                    return true;
                case "sysRemoved": {
                    JSONArray out = new JSONArray();
                    for (String p : getPreferences(MODE_PRIVATE).getStringSet("sistem", new HashSet<>())) if (!apps.installed(p)) out.put(new JSONObject().put("pkg", p).put("title", apps.label(p)));
                    return out;
                }
                case "info": open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Apps.uri(pkg))); return true;
                case "admin": open(new Intent().setComponent(new ComponentName("com.android.settings", "com.android.settings.DeviceAdminSettings")), new Intent(Settings.ACTION_SECURITY_SETTINGS)); return true;
                case "allowUsage": open(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Apps.uri(getPackageName())), new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); return true;
                case "allowFiles":
                    if (Build.VERSION.SDK_INT >= 30) open(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Apps.uri(getPackageName())), new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                    else runOnUiThread(() -> requestPermissions(new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE, Manifest.permission.READ_EXTERNAL_STORAGE }, FILES));
                    return true;
                case "clearCache":
                    if (Build.VERSION.SDK_INT < 30 || !files()) throw new IllegalStateException("Bunun için Android 11 ve dosya erişimi gerekir");
                    runOnUiThread(() -> { try { startActivityForResult(new Intent(StorageManager.ACTION_CLEAR_APP_CACHE), FILES); } catch (ActivityNotFoundException e) { event("toast", "Bu telefon toplu temizlemeyi desteklemiyor."); } });
                    return true;
                case "leftovers": {
                    JSONArray out = new JSONArray();
                    for (Leftovers.Item i : store().find(pkg, a.optString("label"), apps.names(false), apps.names(true)))
                        out.put(new JSONObject().put("path", i.path).put("reason", i.reason).put("bytes", i.bytes).put("files", i.files).put("on", i.selected));
                    return out;
                }
                case "quarantine": {
                    JSONArray p = a.getJSONArray("paths"), bad = new JSONArray();
                    for (int k = 0; k < p.length(); k++) try { store().quarantine(p.getString(k), a.optString("label")); } catch (java.io.IOException e) { bad.put(e.getMessage()); }
                    return bad;
                }
                case "kept": {
                    JSONArray out = new JSONArray();
                    if (files()) for (Leftovers.Kept k : store().kept()) out.put(new JSONObject().put("id", k.id).put("original", k.original).put("label", k.label).put("date", k.date).put("bytes", k.bytes));
                    return out;
                }
                case "restore": store().restore(a.getString("item")); return true;
                case "purge": store().purge(a.getString("item")); return true;
                case "bigFiles": {
                    if (!files()) throw new IOException("Dosya erişimi kapalı");
                    BigFiles b = new BigFiles(storages());
                    JSONArray out = new JSONArray();
                    for (BigFiles.Item i : b.find(50L << 20, 300)) out.put(new JSONObject().put("path", i.path).put("bytes", i.bytes).put("date", i.date));
                    big = b;
                    return out;
                }
                case "bigThumb": return thumb(big().checked(a.getString("path")));
                case "bigOpen": view(big().checked(a.getString("path"))); return true;
                case "bigDelete": {
                    JSONArray p = a.getJSONArray("paths"), bad = new JSONArray(); List<String> gone = new ArrayList<>();
                    for (int k = 0; k < p.length(); k++) try { big().delete(p.getString(k)); gone.add(p.getString(k)); } catch (IOException e) { bad.put(new JSONObject().put("path", p.getString(k)).put("why", e.getMessage())); }
                    if (!gone.isEmpty()) MediaScannerConnection.scanFile(MainActivity.this, gone.toArray(new String[0]), null, null);   // galeride boş kare kalmasın
                    return bad;
                }
                case "updates": releases = Updater.fetch(BuildInfo.VERSION); return releases;
                case "update":
                    if (releases.length() == 0 || !releases.getJSONObject(0).getBoolean("newer")) throw new IllegalStateException("Kurulacak yeni sürüm yok");
                    if (!getPackageManager().canRequestPackageInstalls()) { open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Apps.uri(getPackageName()))); return "izin"; }
                    Updater.install(MainActivity.this, releases.getJSONObject(0), p -> event("progress", p));
                    return "kuruluyor";
                case "site": open(new Intent(Intent.ACTION_VIEW, Uri.parse("https://rivauninstaller.vercel.app/"))); return true;
                case "copy": runOnUiThread(() -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Riva", a.optString("text")))); return true;
                case "bars":
                    runOnUiThread(() -> {
                        boolean light = a.optBoolean("light");
                        getWindow().setStatusBarColor(Color.parseColor(a.optString("top"))); getWindow().setNavigationBarColor(Color.parseColor(a.optString("bottom")));
                        int f = Build.VERSION.SDK_INT >= 26 && light ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
                        getWindow().getDecorView().setSystemUiVisibility(f);
                    });
                    return true;
                case "reload": runOnUiThread(() -> web.reload()); return true;   // sayfanın kendi yenilemesi gezinme sayılıp engellenir
                case "load": return getPreferences(MODE_PRIVATE).getString("ayar", "");
                case "save": getPreferences(MODE_PRIVATE).edit().putString("ayar", a.optString("text")).apply(); return true;
                default: throw new IllegalArgumentException("Bilinmeyen istek: " + cmd);
            }
        }

        private void keepRemoved(String pkg, boolean add) {
            Set<String> s = new HashSet<>(getPreferences(MODE_PRIVATE).getStringSet("sistem", new HashSet<>()));
            if (add) s.add(pkg); else s.remove(pkg);
            getPreferences(MODE_PRIVATE).edit().putStringSet("sistem", s).commit();
        }

        private BigFiles big() throws IOException {
            if (!files()) throw new IOException("Dosya erişimi kapalı");
            if (big == null) throw new IOException("Önce dosyaları ara");
            return big;
        }

        /** Telefonun kendi deposu ve Android 11'den sonra takılı hafıza kartları. */
        private List<File> storages() {
            List<File> out = new ArrayList<>(); out.add(Environment.getExternalStorageDirectory());
            if (Build.VERSION.SDK_INT >= 30) for (android.os.storage.StorageVolume v : getSystemService(StorageManager.class).getStorageVolumes()) {
                File d = v.getDirectory();
                if (d != null && !v.isPrimary() && Environment.MEDIA_MOUNTED.equals(v.getState())) out.add(d);
            }
            return out;
        }

        private String thumb(File f) {
            if (Build.VERSION.SDK_INT < 29) return "";
            String t = java.net.URLConnection.guessContentTypeFromName(f.getName().replace('#', '_'));
            boolean video = f.getName().matches("(?i).*\\.(mp4|mkv|mov|3gp|webm|m4v|avi|ts)");
            if (!video && (t == null || !t.startsWith("image/"))) return "";
            try {
                Bitmap b = video ? ThumbnailUtils.createVideoThumbnail(f, new Size(320, 320), null) : ThumbnailUtils.createImageThumbnail(f, new Size(320, 320), null);
                return Apps.webp(b);
            } catch (IOException | RuntimeException e) { return ""; }   // bozuk ya da tanınmayan dosya: simge gösterilir
        }

        /** Başka uygulamaya dosya yolu verilemez; sistemin ortam kaydındaki adresi verilir. */
        private void view(File f) throws IOException {
            Uri all = MediaStore.Files.getContentUri("external");
            try (Cursor c = getContentResolver().query(all, new String[] { "_id", "mime_type" }, "_data=?", new String[] { f.getPath() }, null)) {
                if (c == null || !c.moveToFirst()) throw new IOException("Bu dosya buradan açılamıyor. Dosyalar uygulamasından bakabilirsin.");
                String mime = c.getString(1) == null ? "*/*" : c.getString(1);
                Uri base = mime.startsWith("video/") ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : mime.startsWith("image/") ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : mime.startsWith("audio/") ? MediaStore.Audio.Media.EXTERNAL_CONTENT_URI : all;
                Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(ContentUris.withAppendedId(base, c.getLong(0)), mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> { try { startActivity(i); } catch (ActivityNotFoundException | SecurityException e) { event("toast", "Bu dosyayı açabilen bir uygulama yok."); } });
            }
        }

        private Leftovers store() throws java.io.IOException {
            if (!files()) throw new java.io.IOException("Dosya erişimi kapalı");
            return new Leftovers(Environment.getExternalStorageDirectory());
        }
    }

    @Override protected void onActivityResult(int q, int result, Intent d) {
        if (q == FILES) { event("resume", null); return; }
        if (q != DELETE || deleteId < 0) return;
        long id = deleteId; String pkg = deletePkg; deleteId = -1;
        // Android 17 vazgeçmeyi RESULT_FIRST_USER ile, neden vermeden bildirir; gerçek hatada neden kodu gelir
        int why = d == null ? 0 : d.getIntExtra("android.intent.extra.INSTALL_RESULT", 0);
        Log.i("Riva", "kaldırma penceresi: " + result + ", " + why);
        boolean cancel = result == RESULT_CANCELED || result == RESULT_FIRST_USER && (why == 0 || why == -5);
        // Pencerenin yanıtına değil, uygulamanın gerçekten gidip gitmediğine bakılır
        work.execute(() -> {
            boolean gone = false;
            for (int i = 0; i < (cancel ? 2 : 20) && !(gone = !apps.installed(pkg)); i++) try { Thread.sleep(250); } catch (InterruptedException e) { break; }
            answer(id, gone ? "gone" : cancel ? "cancel" : "fail", null);
        });
    }

    @Override public void onRequestPermissionsResult(int q, String[] p, int[] r) { event("resume", null); }
}
