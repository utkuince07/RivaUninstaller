package android.content.pm;

/** Yalnızca derleme için imza; gerçek sınıf telefondadır, APK'ya girmez. */
public interface IPackageDeleteObserver2 extends android.os.IInterface {
    void onUserActionRequired(android.content.Intent intent) throws android.os.RemoteException;
    void onPackageDeleted(String packageName, int returnCode, String msg) throws android.os.RemoteException;

    abstract class Stub extends android.os.Binder implements IPackageDeleteObserver2 {
        public Stub() { }
        @Override public android.os.IBinder asBinder() { return this; }
    }
}
