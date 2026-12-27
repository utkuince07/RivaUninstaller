package com.riva.uninstaller;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** Ortak depolamadaki kalıntı klasörleri ve karantina. Android'e bağlı değildir, bilgisayarda da denenir. */
final class Leftovers {
    static final String QUARANTINE = "RivaKarantina";
    /** Android'in ve kullanıcının ortak klasörleri: hiçbir zaman kalıntı sayılmaz. */
    private static final Set<String> KEEP = new HashSet<>(Arrays.asList("android", "alarms", "audiobooks", "dcim", "documents", "download", "downloads",
            "movies", "music", "notifications", "pictures", "podcasts", "recordings", "ringtones", "screenshots", "camera", "videos", "video", "bluetooth",
            "backup", "backups", "books", "fonts", "sounds", "photos", "files", "gallery", "galeri", "kamera", "belgeler", "muzik", "resimler", "indirilenler", "videolar", "filmler", "fotograflar", "lost.dir", "rivakarantina"));
    private static final Pattern PACKAGE = Pattern.compile("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*){2,}$");

    static final class Item { String path, reason; long bytes; int files; boolean selected; }
    static final class Kept { String id, original, label; long date, bytes; }

    final File root, store;

    Leftovers(File root) throws IOException { this.root = root.getCanonicalFile(); store = new File(this.root, QUARANTINE); }

    static String plain(String s) {
        return Normalizer.normalize(s.toLowerCase(Locale.ROOT).replace('ı', 'i'), Normalizer.Form.NFD).replaceAll("[^a-z0-9]", "");
    }

    private static File[] list(File d) { File[] f = d.listFiles(); return f == null ? new File[0] : f; }

    /** Yalnızca deponun kökündeki ya da Android/media içindeki, korunmayan bir klasör karantinaya girebilir. */
    File checked(String path) throws IOException {
        File f = new File(path), c = f.getCanonicalFile(), up = c.getParentFile();
        boolean media = new File(root, "Android/media").equals(up);
        if (!c.equals(f) || !(root.equals(up) || media) || c.getName().startsWith(".") || KEEP.contains(c.getName().toLowerCase(Locale.ROOT)) || KEEP.contains(plain(c.getName())))
            throw new IOException("Bu klasör korunuyor: " + f.getName());
        return c;
    }

    /** pkg boşsa artık yüklü olmayan bütün paketlerin klasörleri; doluysa yalnızca yeni kaldırılan uygulamanınkiler aranır. */
    List<Item> find(String pkg, String label, Collection<String> installed, Collection<String> labels) {
        Set<String> have = new HashSet<>(), names = new HashSet<>();
        for (String p : installed) have.add(p.toLowerCase(Locale.ROOT));
        for (String l : labels) names.add(plain(l));
        String want = label == null ? "" : plain(label);
        List<Item> out = new ArrayList<>();
        List<File> dirs = new ArrayList<>(Arrays.asList(list(root)));
        File media = new File(root, "Android/media");
        dirs.addAll(Arrays.asList(list(media)));
        for (File d : dirs) {
            String n = d.getName();
            if (!d.isDirectory() || have.contains(n.toLowerCase(Locale.ROOT))) continue;
            try { checked(d.getPath()); } catch (IOException e) { continue; }
            boolean byPackage = pkg.isEmpty() ? PACKAGE.matcher(n).matches() : n.equalsIgnoreCase(pkg);
            // Aynı adı taşıyan başka bir uygulama yüklüyse klasör onun olabilir
            boolean byLabel = want.length() >= 4 && plain(n).equals(want) && !names.contains(want);
            if (!byPackage && !byLabel) continue;
            Item i = new Item();
            i.path = d.getPath();
            i.reason = byPackage ? "Paket adıyla eşleşti" : "Uygulama adıyla eşleşti";
            measure(d, i, 0);
            // Fotoğraf, sohbet yedeği gibi kişisel dosyalar buralarda durur: işaretsiz gelir
            i.selected = byPackage && !media.equals(d.getParentFile()) || i.files == 0;
            out.add(i);
        }
        return out;
    }

    private static void measure(File d, Item i, int depth) {
        for (File f : list(d)) {
            if (f.isDirectory()) { if (depth < 40) measure(f, i, depth + 1); }
            else { i.bytes += f.length(); i.files++; }
        }
    }

    void quarantine(String path, String label) throws IOException {
        File from = checked(path);
        if (!from.isDirectory()) throw new IOException("Klasör artık yok: " + from.getName());
        Item size = new Item(); measure(from, size, 0);
        File box = new File(store, UUID.randomUUID().toString());
        if (!box.mkdirs()) throw new IOException("Karantina klasörü oluşturulamadı");
        new File(store, ".nomedia").createNewFile();
        Properties p = new Properties();
        p.setProperty("original", from.getPath()); p.setProperty("label", label == null || label.isEmpty() ? from.getName() : label);
        p.setProperty("date", "" + System.currentTimeMillis()); p.setProperty("bytes", "" + size.bytes);
        try (FileOutputStream o = new FileOutputStream(new File(box, "bilgi"))) { p.store(o, null); }
        if (!from.renameTo(new File(box, "icerik"))) { wipe(box); throw new IOException("Taşınamadı: " + from.getName()); }
    }

    List<Kept> kept() {
        List<Kept> out = new ArrayList<>();
        for (File box : list(store)) {
            if (!new File(box, "icerik").isDirectory()) continue;
            Properties p = new Properties();
            try (FileInputStream in = new FileInputStream(new File(box, "bilgi"))) {
                p.load(in);
                Kept k = new Kept();
                k.id = box.getName(); k.original = p.getProperty("original", ""); k.label = p.getProperty("label", "");
                k.date = Long.parseLong(p.getProperty("date", "0")); k.bytes = Long.parseLong(p.getProperty("bytes", "0"));
                out.add(k);
            } catch (IOException | RuntimeException e) { /* okunamayan kayıt gösterilmez, dosyalar yerinde kalır */ }
        }
        out.sort((a, b) -> Long.compare(b.date, a.date));
        return out;
    }

    private File box(String id) throws IOException {
        File b = new File(store, UUID.fromString(id).toString());
        if (!b.isDirectory()) throw new IOException("Karantinada bulunamadı");
        return b;
    }

    void restore(String id) throws IOException {
        File box = box(id);
        for (Kept k : kept()) if (k.id.equals(id)) {
            File to = checked(k.original);   // kayıt başka bir uygulamaca değiştirilmiş olabilir, yeniden denetlenir
            if (to.exists()) throw new IOException("Eski yerinde aynı adla yeni bir klasör var: " + to.getName());
            to.getParentFile().mkdirs();
            if (!new File(box, "icerik").renameTo(to)) throw new IOException("Geri taşınamadı: " + to.getName());
            wipe(box);
            return;
        }
        throw new IOException("Karantina kaydı okunamadı");
    }

    void purge(String id) throws IOException { if (!wipe(box(id))) throw new IOException("Bazı dosyalar silinemedi"); }

    private static boolean wipe(File f) {
        try { if (f.getCanonicalFile().equals(f.getAbsoluteFile())) for (File c : list(f)) wipe(c); } catch (IOException e) { /* bağlantı: içine girme */ }
        return f.delete();
    }
}
