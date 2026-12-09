package cn.toside.music.mobile.cache;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static cn.toside.music.mobile.cache.Utils.clearCacheFolder;
import static cn.toside.music.mobile.cache.Utils.getDirSize;
import static cn.toside.music.mobile.cache.Utils.isMethodsCompat;

// https://github.com/midas-gufei/react-native-clear-app-cache/tree/master/android/src/main/java/com/learnta/clear
public class CacheModule extends ReactContextBaseJavaModule {
  private final CacheModule cacheModule;

  CacheModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.cacheModule = this;
  }

  @Override
  public String getName() {
    return "CacheModule";
  }


  @ReactMethod
  public void getAppCacheSize(Promise promise) {
    // 计算缓存大小
    long fileSize = 0;
    // File filesDir = getReactApplicationContext().getFilesDir();// /data/data/package_name/files
    File cacheDir = getReactApplicationContext().getCacheDir();// /data/data/package_name/cache
    // fileSize += getDirSize(filesDir);
    fileSize += getDirSize(cacheDir);
    // 2.2版本才有将应用缓存转移到sd卡的功能
    if (isMethodsCompat(android.os.Build.VERSION_CODES.FROYO)) {
      File externalCacheDir = Utils.getExternalCacheDir(getReactApplicationContext());//"<sdcard>/Android/data/<package_name>/cache/"
      fileSize += getDirSize(externalCacheDir);
    }

    promise.resolve(String.valueOf(fileSize));
  }

  //清除缓存
  @ReactMethod
  public void clearAppCache(Promise promise) {
    CacheClearAsyncTask asyncTask = new CacheClearAsyncTask(cacheModule, promise);
    asyncTask.execute(10);
  }

  /**
   * 清除app缓存
   */
  public void clearCache() {

    getReactApplicationContext().deleteDatabase("webview.db");
    getReactApplicationContext().deleteDatabase("webview.db-shm");
    getReactApplicationContext().deleteDatabase("webview.db-wal");
    getReactApplicationContext().deleteDatabase("webviewCache.db");
    getReactApplicationContext().deleteDatabase("webviewCache.db-shm");
    getReactApplicationContext().deleteDatabase("webviewCache.db-wal");
    //清除数据缓存
    // clearCacheFolder(getReactApplicationContext().getFilesDir(), System.currentTimeMillis());
    clearCacheFolder(getReactApplicationContext().getCacheDir(), System.currentTimeMillis());
    //2.2版本才有将应用缓存转移到sd卡的功能
    if (isMethodsCompat(android.os.Build.VERSION_CODES.FROYO)) {
      clearCacheFolder(Utils.getExternalCacheDir(getReactApplicationContext()), System.currentTimeMillis());
    }

  }

  @ReactMethod
  public void enforceCacheLimit(double limitBytes, Promise promise) {
    final long limit = (long) limitBytes;
    new Thread(() -> {
      if (limit <= 0) {
        promise.resolve(0d);
        return;
      }
      File cacheDir = getReactApplicationContext().getCacheDir();
      List<File> files = new ArrayList<>();
      long total = collectFiles(cacheDir, files);
      if (total <= limit) {
        promise.resolve(0d);
        return;
      }
      Collections.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
      long released = 0;
      for (File file : files) {
        if (total <= limit) break;
        long size = file.length();
        if (file.delete()) {
          total -= size;
          released += size;
        }
      }
      promise.resolve((double) released);
    }).start();
  }

  private long collectFiles(File dir, List<File> files) {
    if (dir == null || !dir.exists()) return 0;
    File[] children = dir.listFiles();
    if (children == null) return 0;
    long total = 0;
    for (File child : children) {
      if (child.isDirectory()) {
        // Keep the active TrackPlayer cache directory intact.
        if ("TrackPlayer".equals(child.getName())) continue;
        total += collectFiles(child, files);
      } else {
        files.add(child);
        total += child.length();
      }
    }
    return total;
  }

}
