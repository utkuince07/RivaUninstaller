package android.os;

/** Yalnızca derleme için imza; gerçek sınıf telefondadır, APK'ya girmez. */
public final class ServiceManager {
    public static IBinder getService(String name) { throw new RuntimeException(); }
}
