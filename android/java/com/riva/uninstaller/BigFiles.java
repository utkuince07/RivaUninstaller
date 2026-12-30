package com.riva.uninstaller;

import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.PriorityQueue;
import java.util.Set;

/** Ortak depolamadaki en büyük dosyalar. Yalnızca son aramada bulunan dosya açılabilir ya da silinebilir. Android'e bağlı değildir. */
final class BigFiles {
    static final class Item { String path; long bytes, date; }

    private final List<File> roots = new ArrayList<>();
    private volatile Set<String> found = new HashSet<>();

    BigFiles(List<File> dirs) throws IOException { for (File d : dirs) roots.add(d.getCanonicalFile()); }

    /** Uygulamaların kendi alanı ve Riva'nın karantinası listelenmez. */
    private boolean closed(File d) {
        for (File r : roots) for (String n : new String[] { "android/data", "android/obb", Leftovers.QUARANTINE.toLowerCase(Locale.ROOT) })
            if (d.getPath().toLowerCase(Locale.ROOT).equals((r.getPath() + "/" + n).toLowerCase(Locale.ROOT))) return true;
        return false;
    }

    List<Item> find(long min, int top) {
        PriorityQueue<Item> best = new PriorityQueue<>(Comparator.comparingLong((Item i) -> i.bytes));
        ArrayDeque<File> dirs = new ArrayDeque<>(roots);
        while (!dirs.isEmpty()) {
            File[] list = dirs.pop().listFiles();
            if (list == null) continue;
            for (File f : list) try {
                if (!f.getCanonicalFile().equals(f)) continue;   // bağlantı: gerçek yeri ayrıca taranır
                if (f.isDirectory()) { if (!closed(f)) dirs.push(f); continue; }
                long n = f.length();
                if (n < min || best.size() == top && n <= best.peek().bytes) continue;
                Item i = new Item(); i.path = f.getPath(); i.bytes = n; i.date = f.lastModified();
                best.add(i); if (best.size() > top) best.poll();
            } catch (IOException e) { /* okunamayan dosya atlanır */ }
        }
        List<Item> out = new ArrayList<>(best);
        out.sort((a, b) -> Long.compare(b.bytes, a.bytes));
        Set<String> names = new HashSet<>(); for (Item i : out) names.add(i.path);
        found = names;
        return out;
    }

    /** Listede olan ve o günden beri bir bağlantıyla değiştirilmemiş dosya. */
    File checked(String path) throws IOException {
        File f = new File(path);
        if (!found.contains(path) || !f.getCanonicalFile().equals(f)) throw new IOException("Bu dosya listede yok: " + f.getName());
        if (!f.isFile()) throw new IOException("Dosya artık yok: " + f.getName());
        return f;
    }

    void delete(String path) throws IOException { File f = checked(path); if (!f.delete()) throw new IOException("Silinemedi: " + f.getName()); }
}
