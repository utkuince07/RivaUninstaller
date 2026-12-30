package com.riva.uninstaller;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.function.IntConsumer;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Uygulama içi güncelleme. Kullanıcı istemeden hiçbir şey inmez. APK bu deponun GitHub sürümünden alınır, GitHub'ın bildirdiği
 * SHA-256 özetiyle doğrulanır; Android de imzası aynı değilse kurmaz.
 */
final class Updater {
    private static final String REPO = "utkuince07/RivaUninstaller", FILE = "RivaUninstaller.apk";
    private static final long MAX = 100L << 20;
    static volatile MainActivity ui;

    private static HttpURLConnection get(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(BuildInfo.TEST_SERVER.isEmpty() ? url : url.replaceFirst("^https://[^/]+", BuildInfo.TEST_SERVER)).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setUseCaches(false);
        c.setRequestProperty("User-Agent", "RivaUninstaller");
        if (c.getResponseCode() != 200) { int r = c.getResponseCode(); c.disconnect(); throw new IOException("GitHub yanıtı: " + r); }
        if (!"https".equals(c.getURL().getProtocol()) && BuildInfo.TEST_SERVER.isEmpty()) { c.disconnect(); throw new IOException("Güvenli olmayan adrese yönlendirildi"); }
        return c;
    }

    static int[] parts(String v) {
        if (!v.matches("\\d{1,5}\\.\\d{1,5}\\.\\d{1,5}")) return null;
        return Arrays.stream(v.split("\\.")).mapToInt(Integer::parseInt).toArray();
    }

    static int compare(String a, String b) {
        int[] x = parts(a), y = parts(b);
        for (int i = 0; i < 3; i++) if (x[i] != y[i]) return Integer.compare(x[i], y[i]);
        return 0;
    }

    /** Doğrulanabilir APK'sı olan sürümler, en yenisi başta. */
    static JSONArray fetch(String current) throws Exception {
        HttpURLConnection c = get("https://api.github.com/repos/" + REPO + "/releases?per_page=20");
        ByteArrayOutputStream m = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) {
            byte[] b = new byte[65536]; int n;
            while ((n = in.read(b)) > 0) { m.write(b, 0, n); if (m.size() > 4 << 20) throw new IOException("Sürüm bilgisi çok büyük"); }
        }
        return parse(m.toString("UTF-8"), current);
    }

    static JSONArray parse(String json, String current) throws Exception {
        JSONArray all = new JSONArray(json);
        java.util.List<JSONObject> l = new java.util.ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.getJSONObject(i);
            String tag = r.optString("tag_name");
            if (r.optBoolean("draft") || r.optBoolean("prerelease") || !tag.startsWith("v") || parts(tag.substring(1)) == null) continue;
            JSONArray as = r.getJSONArray("assets");
            for (int k = 0; k < as.length(); k++) {
                JSONObject a = as.getJSONObject(k);
                long size = a.optLong("size");
                if (!a.optString("name").equals(FILE) || !a.optString("digest").matches("sha256:[0-9a-f]{64}") || size <= 0 || size > MAX) continue;
                JSONArray notes = new JSONArray(), notesEn = new JSONArray(), into = notes;   // "### English" başlığından sonrası İngilizce
                for (String s : r.isNull("body") ? new String[0] : r.optString("body").split("\\r?\\n")) {
                    s = s.trim();
                    if (s.matches("#+ English")) into = notesEn;
                    if (s.isEmpty() || s.startsWith("#") || s.contains("Full Changelog")) continue;
                    s = s.replaceFirst("^[-*•]+\\s*", "");
                    if (into.length() < 40) into.put(s.length() > 400 ? s.substring(0, 400) + "…" : s);
                }
                String v = tag.substring(1), d = r.optString("published_at");
                l.add(new JSONObject().put("version", v).put("date", d.length() >= 10 ? d.substring(0, 10) : "").put("size", size).put("sha", a.getString("digest").substring(7)).put("notes", notes).put("notesEn", notesEn).put("newer", compare(v, current) > 0));
            }
        }
        l.sort((a, b) -> compare(b.optString("version"), a.optString("version")));
        return new JSONArray(l);
    }

    static void install(MainActivity a, JSONObject r, IntConsumer progress) throws Exception {
        File f = new File(a.getCacheDir(), "guncelleme.apk");
        try {
            long size = r.getLong("size"), done = 0;
            MessageDigest h = MessageDigest.getInstance("SHA-256");
            HttpURLConnection c = get("https://github.com/" + REPO + "/releases/download/v" + r.getString("version") + "/" + FILE);
            try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(f)) {
                byte[] b = new byte[65536]; int n, last = -1;
                while ((n = in.read(b)) > 0) {
                    if ((done += n) > size) throw new IOException("İndirilen dosya beklenenden büyük");
                    h.update(b, 0, n); o.write(b, 0, n);
                    int p = (int) (done * 100 / size); if (p != last) progress.accept(last = p);
                }
            }
            StringBuilder s = new StringBuilder(); for (byte x : h.digest()) s.append(String.format("%02x", x));
            if (!s.toString().equals(r.getString("sha"))) throw new IOException("İndirilen dosya doğrulanamadı, kurulmadı");
            PackageInstaller pi = a.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(a.getPackageName()); p.setSize(size);
            int id = pi.createSession(p);
            try (PackageInstaller.Session ses = pi.openSession(id)) {
                try (OutputStream o = ses.openWrite("riva", 0, size); InputStream in = new FileInputStream(f)) {
                    byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); ses.fsync(o);
                }
                // Sonucu sistem doldurur: Android 12+ bunun için değiştirilebilir (mutable) ister, hedef açıkça bu uygulamadır
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                ses.commit(PendingIntent.getBroadcast(a, 1, new Intent(a, Result.class), flags).getIntentSender());
            }
        } finally { f.delete(); }
    }

    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            MainActivity a = ui;
            if (a == null) return;
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) a.startActivity(ask);
            } else if (s != PackageInstaller.STATUS_SUCCESS)
                a.event("installFail", s == PackageInstaller.STATUS_FAILURE_ABORTED ? "Kurulumu iptal ettin." : s == PackageInstaller.STATUS_FAILURE_CONFLICT ? "Bu Riva başka bir imzayla kurulmuş. Kaldırıp siteden yeniden kur." : "Android kurulumu tamamlayamadı: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        }
    }
}
