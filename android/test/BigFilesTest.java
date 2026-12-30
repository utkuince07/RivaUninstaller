package com.riva.uninstaller;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/** Büyük dosya bulucunun bilgisayarda çalışan denemesi. */
public class BigFilesTest {
    static int bad;
    static void ok(String n, boolean c) { if (!c) bad++; System.out.println((c ? "ok   " : "FAIL ") + n); }
    static void refuses(String n, BigFiles b, String p) { try { b.delete(p); ok(n, false); } catch (IOException e) { ok(n, true); } }
    static void put(File f, int n) throws IOException { f.getParentFile().mkdirs(); Files.write(f.toPath(), new byte[n]); }

    public static void main(String[] a) throws Exception {
        File r = Files.createTempDirectory("riva").toFile().getCanonicalFile(), card = Files.createTempDirectory("kart").toFile().getCanonicalFile(), out = Files.createTempDirectory("dis").toFile().getCanonicalFile();
        put(new File(r, "DCIM/Camera/v.mp4"), 900); put(new File(r, "Download/k.zip"), 500); put(new File(r, "Download/kucuk.txt"), 10); put(new File(r, "Android/media/com.x/w.mp4"), 700);
        put(new File(r, "Android/data/com.x/gizli.bin"), 5000); put(new File(r, "Android/obb/com.x/o.obb"), 5000); put(new File(r, "RivaKarantina/k/icerik/b"), 5000); put(new File(card, "film.mkv"), 800); put(new File(out, "disarida.bin"), 9000);
        Files.createSymbolicLink(new File(r, "bag").toPath(), out.toPath()); Files.createSymbolicLink(new File(r, "bag.bin").toPath(), new File(out, "disarida.bin").toPath());
        BigFiles b = new BigFiles(Arrays.asList(r, card));
        refuses("aramadan once silmez", b, new File(r, "Download/k.zip").getPath());
        List<BigFiles.Item> l = b.find(100, 10);
        String names = l.stream().map(i -> new File(i.path).getName()).collect(Collectors.joining(" "));
        ok("buyukten kucuge, uygulama alani ve karantina disinda: " + names, names.equals("v.mp4 film.mkv w.mp4 k.zip"));
        ok("boyut ve tarih", l.get(0).bytes == 900 && Math.abs(l.get(0).date - System.currentTimeMillis()) < 60000);
        for (String p : new String[] { "Download/kucuk.txt", "Android/data/com.x/gizli.bin", "bag/disarida.bin", "Download/../Download/k.zip", "yok" }) refuses("listede olmayani silmez: " + p, b, new File(r, p).getPath());
        File z = new File(r, "Download/k.zip"); z.delete(); Files.createSymbolicLink(z.toPath(), new File(out, "disarida.bin").toPath());
        refuses("sonradan baglantiya donen dosyayi silmez", b, z.getPath());
        b.delete(new File(r, "DCIM/Camera/v.mp4").getPath());
        ok("siler, digerleri durur", !new File(r, "DCIM/Camera/v.mp4").exists() && new File(card, "film.mkv").exists() && new File(out, "disarida.bin").exists());
        ok("ust sinir en buyukleri tutar", new BigFiles(Arrays.asList(r, card)).find(100, 1).get(0).path.endsWith("film.mkv"));
        System.out.println("HATA: " + bad); System.exit(bad);
    }
}
