package cn.toside.music.mobile.preload;

import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.util.ArrayList;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

// 【第 310 轮】整首预加载缓存：原生渐进下载 + 本机只读流式服务（与 iOS AppDelegate.mm 的
// LXPreloadServerModule 同协议）。最后 10 秒预取下一首并整曲下载到 cache/preload_music/<token>.<ext>，
// 下一首起播时若还没下完，经 127.0.0.1:<随机端口> 的只读 HTTP（支持 Range）把「已下载前缀 +
// 正在增长的文件」交给 ExoPlayer —— 已缓存的部分直接复用、边播边下，缓冲进度条 = 已下载进度。
public class LXPreloadServerModule extends ReactContextBaseJavaModule {
  private static final String TAG = "LXPreloadServer";
  private static final String EVENT_NAME = "LXPreloadDownload";

  private static class Entry {
    final String token;
    final String path;
    final String mimeType;
    final Object lock = new Object();
    volatile long contentLength = -1;
    volatile long bytesWritten = 0;
    volatile int statusCode = 0;
    volatile boolean finished = false;
    volatile boolean cancelled = false;
    volatile HttpURLConnection connection;

    Entry(String token, String path, String mimeType) {
      this.token = token;
      this.path = path;
      this.mimeType = mimeType;
    }
  }

  private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();
  private ServerSocket serverSocket;
  private int port = 0;

  public LXPreloadServerModule(ReactApplicationContext reactContext) {
    super(reactContext);
  }

  @Override
  public String getName() {
    return "LXPreloadServer";
  }

  private static String mimeType(String ext) {
    String lower = ext == null ? "" : ext.toLowerCase(Locale.ROOT);
    switch (lower) {
      case "mp3": return "audio/mpeg";
      case "flac": return "audio/flac";
      case "m4a":
      case "m4b": return "audio/mp4";
      case "aac": return "audio/aac";
      case "ogg":
      case "opus": return "audio/ogg";
      case "wav": return "audio/wav";
      case "ape": return "audio/x-ape";
      case "wma": return "audio/x-ms-wma";
      default: return "application/octet-stream";
    }
  }

  private synchronized int ensureServer() {
    if (serverSocket != null && !serverSocket.isClosed()) return port;
    try {
      serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
      port = serverSocket.getLocalPort();
    } catch (Exception e) {
      Log.w(TAG, "start server failed", e);
      port = 0;
      return 0;
    }
    final ServerSocket ss = serverSocket;
    Thread thread = new Thread(new Runnable() {
      @Override
      public void run() {
        while (!ss.isClosed()) {
          try {
            final Socket socket = ss.accept();
            Thread client = new Thread(new Runnable() {
              @Override
              public void run() {
                handleClient(socket);
              }
            }, "lx-preload-http");
            client.setDaemon(true);
            client.start();
          } catch (Exception e) {
            if (ss.isClosed()) break;
          }
        }
      }
    }, "lx-preload-accept");
    thread.setDaemon(true);
    thread.start();
    return port;
  }

  @ReactMethod
  public void startDownload(final String token, final String url, final String path, final String ext) {
    if (token == null || token.isEmpty() || url == null || url.isEmpty() || path == null || path.isEmpty()) return;
    cancel(token);
    final Entry entry = new Entry(token, path, mimeType(ext));
    entries.put(token, entry);
    Thread thread = new Thread(new Runnable() {
      @Override
      public void run() {
        runDownload(entry, url);
      }
    }, "lx-preload-dl");
    thread.setDaemon(true);
    thread.start();
  }

  private void runDownload(Entry entry, String url) {
    HttpURLConnection connection = null;
    FileOutputStream output = null;
    try {
      connection = openConnection(url);
      entry.connection = connection;
      int statusCode = connection.getResponseCode();
      long length = getContentLength(connection);
      synchronized (entry.lock) {
        entry.statusCode = statusCode;
        if (length > 0) entry.contentLength = length;
        entry.lock.notifyAll();
      }
      if (statusCode < 200 || statusCode >= 300) {
        finishEntry(entry, false, statusCode, "http " + statusCode);
        return;
      }
      File file = new File(entry.path);
      File parent = file.getParentFile();
      if (parent != null && !parent.exists()) parent.mkdirs();
      output = new FileOutputStream(file, false);
      InputStream input = new BufferedInputStream(connection.getInputStream(), 32 * 1024);
      byte[] data = new byte[32 * 1024];
      int count;
      while ((count = input.read(data)) != -1) {
        if (entry.cancelled) throw new IOException("cancelled");
        output.write(data, 0, count);
        synchronized (entry.lock) {
          entry.bytesWritten += count;
          entry.lock.notifyAll();
        }
      }
      output.close();
      output = null;
      if (entry.cancelled) return;
      boolean ok = entry.bytesWritten > 0 && file.length() > 0;
      finishEntry(entry, ok, statusCode, ok ? "" : "empty");
    } catch (Exception e) {
      if (!entry.cancelled) {
        finishEntry(entry, false, entry.statusCode, e.getMessage() == null ? "download error" : e.getMessage());
      }
    } finally {
      if (output != null) {
        try { output.close(); } catch (Exception ignored) {}
      }
      if (connection != null) {
        try { connection.disconnect(); } catch (Exception ignored) {}
      }
    }
  }

  private static long getContentLength(HttpURLConnection connection) {
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
      return connection.getContentLengthLong();
    }
    return connection.getContentLength();
  }

  private HttpURLConnection openConnection(String url) throws IOException {
    HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
    connection.setConnectTimeout(15000);
    connection.setReadTimeout(30000);
    connection.setInstanceFollowRedirects(true);
    connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 10; Pixel 3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Mobile Safari/537.36");
    connection.connect();
    return connection;
  }

  private void finishEntry(Entry entry, boolean ok, int statusCode, String message) {
    synchronized (entry.lock) {
      entry.finished = true;
      if (!ok) entry.cancelled = true;
      entry.lock.notifyAll();
    }
    if (!ok) entries.remove(entry.token, entry);
    emit(entry.token, ok ? "done" : "error", statusCode, entry.bytesWritten, message == null ? "" : message);
  }

  private void emit(String token, String type, int statusCode, long bytesWritten, String message) {
    ReactApplicationContext context = getReactApplicationContext();
    if (context == null || !context.hasActiveReactInstance()) return;
    try {
      WritableMap map = Arguments.createMap();
      map.putString("token", token == null ? "" : token);
      map.putString("type", type == null ? "" : type);
      map.putInt("statusCode", statusCode);
      map.putDouble("bytesWritten", (double) bytesWritten);
      map.putString("message", message == null ? "" : message);
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit(EVENT_NAME, map);
    } catch (Exception e) {
      Log.w(TAG, "emit event failed", e);
    }
  }

  @ReactMethod
  public void cancel(String token) {
    if (token == null) return;
    final Entry entry = entries.remove(token);
    if (entry == null) return;
    synchronized (entry.lock) {
      entry.cancelled = true;
      entry.finished = true;
      entry.lock.notifyAll();
    }
    final HttpURLConnection connection = entry.connection;
    if (connection != null) {
      Thread closer = new Thread(new Runnable() {
        @Override
        public void run() {
          try { connection.disconnect(); } catch (Exception ignored) {}
        }
      });
      closer.setDaemon(true);
      closer.start();
    }
  }

  @ReactMethod
  public void cancelAll() {
    for (String token : new ArrayList<>(entries.keySet())) {
      cancel(token);
    }
  }

  @ReactMethod
  public void getUrl(String token, String ext, Promise promise) {
    if (token == null || token.isEmpty() || !entries.containsKey(token)) {
      promise.resolve(null);
      return;
    }
    int p = ensureServer();
    if (p <= 0) {
      promise.resolve(null);
      return;
    }
    String safeExt = (ext == null || ext.isEmpty()) ? "mp3" : ext;
    promise.resolve("http://127.0.0.1:" + p + "/preload/" + token + "." + safeExt);
  }

  @ReactMethod
  public void addListener(String eventName) {
    // NativeEventEmitter 需要的空实现
  }

  @ReactMethod
  public void removeListeners(double count) {
  }

  private void sendText(OutputStream out, String text) {
    try {
      out.write(text.getBytes("ISO-8859-1"));
      out.flush();
    } catch (Exception ignored) {}
  }

  private void handleClient(Socket socket) {
    OutputStream out = null;
    RandomAccessFile file = null;
    try {
      socket.setSoTimeout(5000);
      InputStream in = socket.getInputStream();
      ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
      byte[] b = new byte[1024];
      while (headerBuf.size() < 16384) {
        int n = in.read(b);
        if (n <= 0) break;
        headerBuf.write(b, 0, n);
        String text = new String(headerBuf.toByteArray(), "ISO-8859-1");
        if (text.contains("\r\n\r\n")) break;
      }
      String request = new String(headerBuf.toByteArray(), "ISO-8859-1");
      if (request.isEmpty()) return;
      socket.setSoTimeout(0);
      out = socket.getOutputStream();
      String[] lines = request.split("\r\n");
      String[] parts = lines.length > 0 ? lines[0].split(" ") : new String[0];
      String method = parts.length > 0 ? parts[0] : "";
      String target = parts.length > 1 ? parts[1] : "";
      if (!method.equals("GET") && !method.equals("HEAD")) {
        sendText(out, "HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
      }
      String token = null;
      String prefix = "/preload/";
      if (target.startsWith(prefix)) {
        String rest = target.substring(prefix.length());
        int q = rest.indexOf('?');
        if (q >= 0) rest = rest.substring(0, q);
        int dot = rest.lastIndexOf('.');
        token = dot >= 0 ? rest.substring(0, dot) : rest;
      }
      Entry entry = token == null ? null : entries.get(token);
      if (entry == null) {
        sendText(out, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
      }
      long rangeStart = -1;
      long rangeEnd = -1;
      boolean hasRange = false;
      for (String line : lines) {
        if (!line.toLowerCase(Locale.ROOT).startsWith("range:")) continue;
        String value = line.substring(6).trim();
        if (!value.toLowerCase(Locale.ROOT).startsWith("bytes=")) break;
        String spec = value.substring(6);
        int dash = spec.indexOf('-');
        if (dash < 0) break;
        String startStr = spec.substring(0, dash);
        String endStr = spec.substring(dash + 1);
        try {
          if (!startStr.isEmpty()) rangeStart = Long.parseLong(startStr);
          if (!endStr.isEmpty()) rangeEnd = Long.parseLong(endStr);
        } catch (NumberFormatException ignored) {}
        if (rangeStart < 0) rangeStart = 0;
        hasRange = true;
        break;
      }
      synchronized (entry.lock) {
        long deadline = System.currentTimeMillis() + 3000;
        while (entry.contentLength <= 0 && !entry.finished && !entry.cancelled && System.currentTimeMillis() < deadline) {
          try {
            entry.lock.wait(100);
          } catch (InterruptedException ignored) {
            break;
          }
        }
      }
      if (entry.cancelled) return;
      long total = entry.contentLength;
      long start = rangeStart > 0 ? rangeStart : 0;
      long end = -1;
      if (total > 0) {
        end = total - 1;
        if (rangeEnd >= 0 && rangeEnd < end) end = rangeEnd;
      } else if (rangeEnd >= 0) {
        end = rangeEnd;
      }
      if (total > 0 && start >= total) {
        sendText(out, "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + total + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
      }
      String mime = entry.mimeType == null || entry.mimeType.isEmpty() ? "application/octet-stream" : entry.mimeType;
      StringBuilder header = new StringBuilder();
      if (total > 0) {
        long contentLength = end >= start ? (end - start + 1) : 0;
        if (hasRange) {
          header.append("HTTP/1.1 206 Partial Content\r\nContent-Range: bytes ").append(start).append("-").append(end).append("/").append(total).append("\r\n");
        } else {
          header.append("HTTP/1.1 200 OK\r\n");
        }
        header.append("Content-Type: ").append(mime).append("\r\nAccept-Ranges: bytes\r\nContent-Length: ").append(contentLength).append("\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
      } else {
        header.append("HTTP/1.1 200 OK\r\nContent-Type: ").append(mime).append("\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
      }
      sendText(out, header.toString());
      if (method.equals("HEAD")) return;
      long toSend = -1;
      if (total > 0) toSend = end >= start ? (end - start + 1) : 0;
      long sent = 0;
      File fileObj = new File(entry.path);
      byte[] chunk = new byte[32 * 1024];
      while (!entry.cancelled) {
        if (file == null && fileObj.exists()) {
          try {
            file = new RandomAccessFile(fileObj, "r");
          } catch (Exception ignored) {}
        }
        long available = file != null ? file.length() : 0;
        while (available > start + sent && (toSend < 0 || sent < toSend)) {
          long want = available - (start + sent);
          if (want > chunk.length) want = chunk.length;
          if (toSend >= 0 && sent + want > toSend) want = toSend - sent;
          file.seek(start + sent);
          int r = file.read(chunk, 0, (int) want);
          if (r <= 0) break;
          out.write(chunk, 0, r);
          sent += r;
        }
        out.flush();
        if (toSend >= 0 && sent >= toSend) break;
        if (entry.finished) {
          if (file == null) break;
          if (start + sent >= file.length()) break;
        }
        if (entry.cancelled) break;
        synchronized (entry.lock) {
          if (!entry.cancelled && !entry.finished) {
            try {
              entry.lock.wait(150);
            } catch (InterruptedException ignored) {
              break;
            }
          }
        }
      }
    } catch (Exception ignored) {
    } finally {
      if (file != null) {
        try { file.close(); } catch (Exception ignored) {}
      }
      if (out != null) {
        try { out.close(); } catch (Exception ignored) {}
      }
      try { socket.close(); } catch (Exception ignored) {}
    }
  }
}
