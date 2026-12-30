package com.riva.uninstaller;

import android.app.AppOpsManager;
import android.app.admin.DevicePolicyManager;
import android.app.usage.StorageStats;
import android.app.usage.StorageStatsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Process;
import android.os.storage.StorageManager;
import android.provider.Settings;
import android.provider.Telephony;
import android.telecom.TelecomManager;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Yüklü uygulamalar, boyutları ve son kullanımları. */
final class Apps {
    private final Context c;
    private final PackageManager pm;

    Apps(Context c) { this.c = c; pm = c.getPackageManager(); }

    boolean usageAllowed() {
        AppOpsManager o = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
        return o.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }

    boolean installed(String pkg) {
        try { return (pm.getApplicationInfo(pkg, 0).flags & ApplicationInfo.FLAG_INSTALLED) != 0; } catch (PackageManager.NameNotFoundException e) { return false; }
    }

    /** Kaldırılınca telefonu kullanılmaz hâle getirebilecek paketler. */
    private Set<String> critical() {
        Set<String> s = new HashSet<>();
        ResolveInfo home = pm.resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
        if (home != null) s.add(home.activityInfo.packageName);
        String ime = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        if (ime != null && ime.contains("/")) s.add(ime.substring(0, ime.indexOf('/')));
        try {
            s.add(((TelecomManager) c.getSystemService(Context.TELECOM_SERVICE)).getDefaultDialerPackage());
            s.add(Telephony.Sms.getDefaultSmsPackage(c));
        } catch (RuntimeException e) { /* tablette telefon yok */ }
        return s;
    }

    private static boolean core(PackageInfo p, Set<String> critical) {
        String n = p.packageName, u = p.sharedUserId;
        return critical.contains(n) || (p.applicationInfo.flags & ApplicationInfo.FLAG_PERSISTENT) != 0 || u != null && u.startsWith("android.uid.") || n.equals("android") || n.startsWith("com.google.android.gms") || n.equals("com.google.android.gsf")
                || n.matches("(?i).*(systemui|settings|packageinstaller|permissioncontroller|webview|provider|networkstack|bluetooth|telephony|launcher|keyguard|overlay|mainline|modulemetadata|captiveportal|certinstaller|shell|setupwizard|telecom|incallui|inputdevices|documentsui|externalstorage|systemmanager|securitycenter|securityadd|securitycore|finddevice|miui\\.(home|core|system|rom|cloudservice|guardprovider)|xiaomi\\.account|ims|wifi|nfc).*");
    }

    JSONArray list() throws JSONException {
        Set<String> critical = critical(), admins = new HashSet<>();
        List<ComponentName> a = ((DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE)).getActiveAdmins();
        if (a != null) for (ComponentName n : a) admins.add(n.getPackageName());
        JSONArray out = new JSONArray();
        for (PackageInfo p : pm.getInstalledPackages(0)) {
            ApplicationInfo i = p.applicationInfo;
            if (i == null || p.packageName.equals(c.getPackageName())) continue;
            boolean sys = (i.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
            long apk = new File(i.sourceDir).length();
            if (i.splitSourceDirs != null) for (String s : i.splitSourceDirs) apk += new File(s).length();
            out.put(new JSONObject().put("pkg", p.packageName).put("title", String.valueOf(pm.getApplicationLabel(i))).put("version", p.versionName == null ? "" : p.versionName)
                    .put("installed", p.firstInstallTime).put("bytes", apk).put("sys", sys).put("core", sys && core(p, critical)).put("off", !i.enabled).put("admin", admins.contains(p.packageName)));
        }
        return out;
    }

    /** Telefonla gelmiş ve kaldırılması telefonu bozmayacak uygulama mı? Arayüze güvenilmez, burada yeniden bakılır. */
    boolean removable(String pkg) {
        try { PackageInfo p = pm.getPackageInfo(pkg, 0); return (p.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0 && !core(p, critical()); }
        catch (PackageManager.NameNotFoundException e) { return false; }
    }

    String label(String pkg) {
        try { return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg, PackageManager.MATCH_UNINSTALLED_PACKAGES))); } catch (PackageManager.NameNotFoundException e) { return pkg; }
    }

    /** {paket: {app, data, cache, last}}; kullanım erişimi gerekir. */
    JSONObject usage() throws JSONException {
        JSONObject out = new JSONObject();
        if (!usageAllowed()) return out;
        long now = System.currentTimeMillis();
        Map<String, Long> last = new HashMap<>();
        UsageStatsManager um = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
        for (int span : new int[] { UsageStatsManager.INTERVAL_YEARLY, UsageStatsManager.INTERVAL_MONTHLY, UsageStatsManager.INTERVAL_DAILY }) {
            List<UsageStats> l = um.queryUsageStats(span, now - 730L * 86400000, now);
            if (l != null) for (UsageStats u : l) if (u.getLastTimeUsed() > 1262304000000L) last.merge(u.getPackageName(), u.getLastTimeUsed(), Math::max);
        }
        StorageStatsManager sm = (StorageStatsManager) c.getSystemService(Context.STORAGE_STATS_SERVICE);
        for (ApplicationInfo i : pm.getInstalledApplications(0)) {
            JSONObject o = new JSONObject().put("last", last.containsKey(i.packageName) ? last.get(i.packageName) : 0L);
            try {
                StorageStats s = sm.queryStatsForPackage(i.storageUuid, i.packageName, Process.myUserHandle());
                o.put("app", s.getAppBytes()).put("data", s.getDataBytes()).put("cache", s.getCacheBytes());
            } catch (Exception e) { /* ölçülemeyen uygulamada yalnızca kurulum boyutu gösterilir */ }
            out.put(i.packageName, o);
        }
        return out;
    }

    JSONObject disk() throws Exception {
        StorageStatsManager sm = (StorageStatsManager) c.getSystemService(Context.STORAGE_STATS_SERVICE);
        return new JSONObject().put("total", sm.getTotalBytes(StorageManager.UUID_DEFAULT)).put("free", sm.getFreeBytes(StorageManager.UUID_DEFAULT));
    }

    static String webp(Bitmap b) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.WEBP, 80, o); b.recycle();
        return "data:image/webp;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
    }

    JSONObject icons(JSONArray pkgs) throws JSONException {
        JSONObject out = new JSONObject();
        for (int k = 0; k < pkgs.length(); k++) try {
            Drawable d = pm.getApplicationIcon(pkgs.getString(k));
            Bitmap b = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
            d.setBounds(0, 0, 96, 96); d.draw(new Canvas(b));
            out.put(pkgs.getString(k), webp(b));
        } catch (PackageManager.NameNotFoundException | RuntimeException e) { /* simgesiz: baş harf gösterilir */ }
        return out;
    }

    List<String> names(boolean labels) {
        List<String> l = new ArrayList<>();
        for (ApplicationInfo i : pm.getInstalledApplications(0)) l.add(labels ? String.valueOf(pm.getApplicationLabel(i)) : i.packageName);
        return l;
    }

    static Uri uri(String pkg) { return Uri.fromParts("package", pkg, null); }
}
