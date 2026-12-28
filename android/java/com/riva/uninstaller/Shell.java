package com.riva.uninstaller;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.IPackageDeleteObserver2;
import android.content.pm.IPackageManager;
import android.content.pm.PackageManager;
import android.content.pm.VersionedPackage;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.Process;
import android.os.RemoteException;
import android.os.ServiceManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import rikka.shizuku.Shizuku;

/** Telefonla gelen uygulamaları Shizuku yetkisiyle bu kullanıcıdan kaldırır ve geri getirir. */
final class Shell {
    static final String APP = "moe.shizuku.privileged.api";
    private static final int REMOVE = 1, RESTORE = 2, DESTROY = 16777115;
    private static final String TOKEN = "com.riva.uninstaller.Shell", PACKAGE = "[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)*";

    static String state(Context c) {
        if (!Shizuku.pingBinder()) {
            try { c.getPackageManager().getApplicationInfo(APP, 0); return "kapali"; } catch (PackageManager.NameNotFoundException e) { return "yok"; }
        }
        if (Shizuku.isPreV11()) return "eski";
        return Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED ? "hazir" : "izin";
    }

    /** İzin penceresini açar, yanıtı bekler. Kullanıcı daha önce kalıcı reddettiyse hemen döner. */
    static void ask() throws InterruptedException {
        CountDownLatch done = new CountDownLatch(1);
        Shizuku.OnRequestPermissionResultListener l = (code, result) -> done.countDown();
        Shizuku.addRequestPermissionResultListener(l);
        try { Shizuku.requestPermission(7); done.await(2, TimeUnit.MINUTES); } finally { Shizuku.removeRequestPermissionResultListener(l); }
    }

    static void remove(Context c, String pkg) throws Exception { call(c, REMOVE, pkg); }
    static void restore(Context c, String pkg) throws Exception { call(c, RESTORE, pkg); }

    private static void call(Context c, int what, String pkg) throws Exception {
        if (!"hazir".equals(state(c))) throw new IOException("Shizuku hazır değil");
        Shizuku.UserServiceArgs a = new Shizuku.UserServiceArgs(new ComponentName(c, Worker.class)).daemon(false).processNameSuffix("kaldir").version(2);
        CountDownLatch up = new CountDownLatch(1);
        IBinder[] b = new IBinder[1];
        ServiceConnection s = new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName n, IBinder i) { b[0] = i; up.countDown(); }
            @Override public void onServiceDisconnected(ComponentName n) { }
        };
        Shizuku.bindUserService(a, s);
        try {
            if (!up.await(30, TimeUnit.SECONDS) || b[0] == null) throw new IOException("Shizuku yanıt vermedi. Shizuku'yu yeniden başlatıp dene.");
            Parcel in = Parcel.obtain(), out = Parcel.obtain();
            try {
                in.writeInterfaceToken(TOKEN); in.writeString(pkg); in.writeInt(Process.myUid() / 100000);
                b[0].transact(what, in, out, 0); out.readException();
                String r = out.readString();
                if (r == null || !r.isEmpty()) throw new IOException("Android izin vermedi: " + r);
            } finally { in.recycle(); out.recycle(); }
        } finally { try { Shizuku.unbindUserService(a, s, true); } catch (RuntimeException e) { /* Shizuku bu arada kapandı */ } }
    }

    /** Shizuku'nun kabuk yetkisiyle başlattığı ayrı işlem. Yalnızca iki sabit iş yapar, dışarıdan komut kabul etmez. */
    public static final class Worker extends Binder {
        public Worker() { }

        @Override protected boolean onTransact(int code, Parcel in, Parcel out, int flags) throws RemoteException {
            if (code == DESTROY) { System.exit(0); return true; }
            if (code != REMOVE && code != RESTORE) return super.onTransact(code, in, out, flags);
            in.enforceInterface(TOKEN);
            String pkg = in.readString(), user = "" + in.readInt(), r;
            if (pkg == null || !pkg.matches(PACKAGE)) r = "geçersiz paket adı";
            else try {
                r = code == REMOVE ? run("Success", "pm", "uninstall", "--user", user, pkg) : run("installed for user", "cmd", "package", "install-existing", "--user", user, pkg);
                // Android 17: pm komutu bunu yalnızca root'a yaptırır, paket hizmeti ise kabuk yetkisini kabul eder
                if (code == REMOVE && r.contains("only root can")) r = delete(pkg, Integer.parseInt(user));
            } catch (Exception | LinkageError e) { r = e.toString(); }
            out.writeNoException(); out.writeString(r);
            return true;
        }

        private static String run(String good, String... cmd) throws IOException, InterruptedException {
            java.lang.Process p = new ProcessBuilder(cmd).redirectErrorStream(true).start();
            ByteArrayOutputStream m = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n;
            try (InputStream i = p.getInputStream()) { while ((n = i.read(b)) > 0) if (m.size() < 65536) m.write(b, 0, n); }
            String text = m.toString().trim();
            return p.waitFor() == 0 && text.contains(good) ? "" : text.isEmpty() ? "yanıt yok" : text.length() > 300 ? text.substring(0, 300) : text;
        }

        private static String delete(String pkg, int user) throws RemoteException, InterruptedException {
            CountDownLatch done = new CountDownLatch(1);
            String[] r = { "yanıt gelmedi" };
            IPackageManager.Stub.asInterface(ServiceManager.getService("package")).deletePackageVersioned(new VersionedPackage(pkg, PackageManager.VERSION_CODE_HIGHEST), new IPackageDeleteObserver2.Stub() {
                @Override public void onUserActionRequired(Intent i) { r[0] = "ek onay istendi"; done.countDown(); }
                @Override public void onPackageDeleted(String p, int code, String msg) {
                    r[0] = code == 1 ? "" : code == -2 ? "uygulama cihaz yöneticisi" : code == -3 || code == -4 ? "telefon yöneticisi kaldırmayı engellemiş" : code == -6 ? "başka uygulamalar bunu kullanıyor" : "bu uygulama korunuyor (" + code + ")";
                    done.countDown();
                }
            }, user, 4 /* DELETE_SYSTEM_APP */);
            done.await(90, TimeUnit.SECONDS);
            return r[0];
        }
    }
}
