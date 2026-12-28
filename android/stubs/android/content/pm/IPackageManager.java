package android.content.pm;

/** Yalnızca derleme için imza; gerçek sınıf telefondadır, APK'ya girmez. */
public interface IPackageManager extends android.os.IInterface {
    void deletePackageVersioned(VersionedPackage pkg, IPackageDeleteObserver2 observer, int userId, int flags) throws android.os.RemoteException;

    abstract class Stub extends android.os.Binder implements IPackageManager {
        public static IPackageManager asInterface(android.os.IBinder b) { throw new RuntimeException(); }
    }
}
