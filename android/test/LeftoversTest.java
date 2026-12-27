package com.riva.uninstaller;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/** Bilgisayarda çalışan deneme: java -cp ... com.riva.uninstaller.LeftoversTest */
public class LeftoversTest {
    static int bad;
    static void ok(String n, boolean c) { if (!c) bad++; System.out.println((c ? "ok   " : "FAIL ") + n); }
    interface Io { void run() throws IOException; }
    static void refuses(String n, Io r) { try { r.run(); ok(n, false); } catch (IOException | IllegalArgumentException e) { ok(n, true); } }
    static String names(List<Leftovers.Item> l) { return l.stream().map(i -> new File(i.path).getName() + (i.selected ? "+" : "-")).sorted().collect(Collectors.joining(" ")); }

    public static void main(String[] a) throws Exception {
        File r = Files.createTempDirectory("riva").toFile().getCanonicalFile();
        for (String d : new String[] { "DCIM/x", "Download", "Android/data/com.eski.oyun", "Android/media/com.eski.oyun", "Android/media/com.duran.uygulama", "com.eski.oyun/kayit", "com.baska.eski", "Eski Oyun", "Müzik", ".gizli.a.b", "Belge.v1", "Duran" }) new File(r, d).mkdirs();
        Files.write(new File(r, "com.eski.oyun/kayit/a").toPath(), new byte[1000]);
        Files.write(new File(r, "Android/media/com.eski.oyun/foto.jpg").toPath(), new byte[5]);
        Files.write(new File(r, "Eski Oyun/b").toPath(), new byte[5]);
        Leftovers l = new Leftovers(r);
        List<String> inst = Arrays.asList("com.duran.uygulama"), lab = Arrays.asList("Duran");
        ok("kaldirilanin klasorleri", names(l.find("com.eski.oyun", "Eski Oyun", inst, lab)).equals("Eski Oyun- com.eski.oyun+ com.eski.oyun-"));
        ok("genel tarama", names(l.find("", "", inst, lab)).equals("com.baska.eski+ com.eski.oyun+ com.eski.oyun-"));
        ok("ayni adli yuklu uygulama", l.find("com.x.y", "Duran", inst, lab).isEmpty());
        ok("ortak klasor adi", l.find("com.x.y", "Download", inst, lab).isEmpty() && l.find("com.x.y", "Müzik", inst, lab).isEmpty());
        for (String p : new String[] { "DCIM", "Android", "Android/data/com.eski.oyun", "Android/media", "com.eski.oyun/kayit", "../x", "RivaKarantina", ".gizli.a.b", "com.eski.oyun/../DCIM", "" }) refuses("korunur: " + p, () -> l.quarantine(new File(r, p).getPath(), "x"));
        File out = Files.createTempDirectory("dis").toFile(), link = new File(r, "com.bag.lanti"); Files.write(new File(out, "onemli").toPath(), new byte[3]);
        Files.createSymbolicLink(link.toPath(), out.toPath()); refuses("baglanti korunur", () -> l.quarantine(link.getPath(), "x"));

        l.quarantine(new File(r, "com.eski.oyun").getPath(), "Eski Oyun");
        Leftovers.Kept k = l.kept().get(0);
        ok("karantina", !new File(r, "com.eski.oyun").exists() && k.bytes == 1000 && k.label.equals("Eski Oyun") && l.kept().size() == 1);
        new File(r, "com.eski.oyun").mkdir(); refuses("ustune yazmaz", () -> l.restore(k.id)); new File(r, "com.eski.oyun").delete();
        l.restore(k.id); ok("geri yukler", new File(r, "com.eski.oyun/kayit/a").length() == 1000 && l.kept().isEmpty());
        l.quarantine(new File(r, "com.eski.oyun").getPath(), ""); String id = l.kept().get(0).id;
        File info = new File(l.store, id + "/bilgi"); Files.write(info.toPath(), new String(Files.readAllBytes(info.toPath())).replaceAll("original=.*", "original=" + r + "/DCIM/calinti").getBytes());
        refuses("degistirilmis kayit", () -> l.restore(id)); refuses("kimlikle yol kacisi", () -> l.purge("../DCIM"));
        Files.createSymbolicLink(new File(l.store, id + "/icerik/bag").toPath(), out.toPath());
        l.purge(id); ok("kalici siler, baglantinin hedefine dokunmaz", !new File(l.store, id).exists() && new File(out, "onemli").exists() && new File(r, "DCIM/x").exists());
        System.out.println("HATA: " + bad); System.exit(bad);
    }
}
