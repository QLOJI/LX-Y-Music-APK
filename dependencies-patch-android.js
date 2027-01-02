// Android-only dependency patches for the iOS-adapted source tree.
// Keeps the existing iOS patch script untouched while enabling TrackPlayer
// AudioEffect/PCM sound effects and pitch control on Android.

const fs = require('node:fs')
const path = require('node:path')

const rootPath = __dirname
const lxSoundEffectAudioProcessorSource = fs.readFileSync(path.join(rootPath, 'patches/android/LXSoundEffectAudioProcessor.java'), 'utf8')
const lxAudioSessionSource = fs.readFileSync(path.join(rootPath, 'patches/android/LXAudioSession.java'), 'utf8')

const patchTargets = [
  {
    filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/player/ExoPlayback.java',
    changes: [
      {
        from: `import androidx.media3.exoplayer.ExoPlaybackException;
import androidx.media3.exoplayer.metadata.MetadataOutput;`,
        to: `import androidx.media3.exoplayer.ExoPlaybackException;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.metadata.MetadataOutput;
import com.guichaguri.trackplayer.service.LXAudioSession;`,
      },
      {
        from: `    public void initialize() {
        player.addListener(this);
    }`,
        to: `    public void initialize() {
        player.addListener(this);
        syncAudioSession();
    }

    private void syncAudioSession() {
        if (player instanceof ExoPlayer) {
            LXAudioSession.update(context, ((ExoPlayer) player).getAudioSessionId());
        }
    }`,
      },
      {
        from: `    private void handlePlaybackStateChange() {
        int state = getState();`,
        to: `    private void handlePlaybackStateChange() {
        syncAudioSession();
        int state = getState();`,
      },
      {
        from: `    public void setRate(float rate) {
        player.setPlaybackParameters(new PlaybackParameters(rate, player.getPlaybackParameters().pitch));
    }`,
        to: `    public void setRate(float rate) {
        player.setPlaybackParameters(new PlaybackParameters(rate, player.getPlaybackParameters().pitch));
    }

    public void setPitch(float pitch) {
        player.setPlaybackParameters(new PlaybackParameters(player.getPlaybackParameters().speed, pitch));
    }`,
      },
    ],
  },
  {
    filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/MusicManager.java',
    changes: [
      {
        from: `import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;`,
        to: `import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;`,
      },
      {
        from: `        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(service);`,
        to: `        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(service) {
            @Override
            protected AudioSink buildAudioSink(Context context, boolean enableFloatOutput, boolean enableAudioTrackPlaybackParams) {
                return new DefaultAudioSink.Builder(context)
                        .setEnableFloatOutput(false)
                        .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                        .setAudioProcessors(new AudioProcessor[]{new LXSoundEffectAudioProcessor()})
                        .build();
            }
        };`,
      },
    ],
  },
  {
    filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/module/MusicModule.java',
    changes: [
      {
        from: `    @ReactMethod
    public void getRate(final Promise callback) {
        waitForConnection(() -> callback.resolve(binder.getPlayback().getRate()));
    }`,
        to: `    @ReactMethod
    public void getRate(final Promise callback) {
        waitForConnection(() -> callback.resolve(binder.getPlayback().getRate()));
    }

    @ReactMethod
    public void setPitch(final float pitch, final Promise callback) {
        waitForConnection(() -> {
            binder.getPlayback().setPitch(pitch);
            callback.resolve(null);
        });
    }`,
      },
    ],
  },
  {
    // 【r326/r327】安卓后台通知栏/控制中心按钮无反应：
    // 1) 媒体事件直接走 RCTDeviceEventEmitter 送给 JS（不再依赖 LocalBroadcast 接收者）；
    // 2) 通知按钮 PendingIntent 改成包内广播到 MusicService 动态注册的接收者（不走 startService，
    //    避开后台启动服务限制导致多次点击后失效；同时保留 onStartCommand 分支兜底）。
    filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/MusicService.java',
    changes: [
      {
        from: `import android.content.Intent;`,
        to: `import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;`,
      },
      {
        from: `    MusicManager manager;
    Handler handler;`,
        to: `    MusicManager manager;
    Handler handler;
    private final BroadcastReceiver lxMediaActionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            handleLxMediaAction(intent);
        }
    };

    private void handleLxMediaAction(Intent intent) {
        if (intent == null) return;
        long lxAction = intent.getLongExtra("lx_media_action", 0);
        if (lxAction == PlaybackStateCompat.ACTION_PLAY) {
            emit(MusicEvents.BUTTON_PLAY, null);
        } else if (lxAction == PlaybackStateCompat.ACTION_PAUSE) {
            emit(MusicEvents.BUTTON_PAUSE, null);
        } else if (lxAction == PlaybackStateCompat.ACTION_STOP) {
            emit(MusicEvents.BUTTON_STOP, null);
        } else if (lxAction == PlaybackStateCompat.ACTION_SKIP_TO_NEXT) {
            emit(MusicEvents.BUTTON_SKIP_NEXT, null);
        } else if (lxAction == PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS) {
            emit(MusicEvents.BUTTON_SKIP_PREVIOUS, null);
        }
    }`,
      },
      {
        from: `    @Override
    public void onCreate() {
        super.onCreate();
        String channel = Utils.getNotificationChannel(this);
        startForeground(1, new NotificationCompat.Builder(this, channel).build());
    }`,
        to: `    @Override
    public void onCreate() {
        super.onCreate();
        String channel = Utils.getNotificationChannel(this);
        startForeground(1, new NotificationCompat.Builder(this, channel).build());
        try {
            registerReceiver(lxMediaActionReceiver, new IntentFilter("com.guichaguri.trackplayer.LX_MEDIA_ACTION"));
        } catch (Exception ignored) {}
    }`,
      },
      {
        from: `    @Override
    public void onDestroy() {
        super.onDestroy();

        destroy();
        stopForeground(true);
    }`,
        to: `    @Override
    public void onDestroy() {
        try {
            unregisterReceiver(lxMediaActionReceiver);
        } catch (Exception ignored) {}
        super.onDestroy();

        destroy();
        stopForeground(true);
    }`,
      },
      {
        from: `import android.os.Handler;
import android.os.IBinder;`,
        to: `import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.support.v4.media.session.PlaybackStateCompat;`,
      },
      {
        from: `import com.facebook.react.bridge.ReactContext;
import com.facebook.react.jstasks.HeadlessJsTaskConfig;`,
        to: `import com.facebook.react.bridge.ReactContext;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.jstasks.HeadlessJsTaskConfig;
import com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter;
import com.guichaguri.trackplayer.module.MusicEvents;`,
      },
      {
        from: `    public void emit(String event, Bundle data) {
        Intent intent = new Intent(Utils.EVENT_INTENT);

        intent.putExtra("event", event);
        if(data != null) intent.putExtra("data", data);

        LocalBroadcastManager.getInstance(this).sendBroadcast(intent);
    }`,
        to: `    public void emit(String event, Bundle data) {
        ReactContext reactContext = null;
        try {
            reactContext = getReactNativeHost().getReactInstanceManager().getCurrentReactContext();
        } catch (Exception ignored) {}
        if (reactContext != null) {
            final ReactContext ctx = reactContext;
            final Bundle eventData = data;
            final String eventName = event;
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override
                public void run() {
                    try {
                        WritableMap map = eventData != null ? Arguments.fromBundle(eventData) : null;
                        ctx.getJSModule(RCTDeviceEventEmitter.class).emit(eventName, map);
                    } catch (Exception ignored) {}
                }
            });
            return;
        }
        Intent intent = new Intent(Utils.EVENT_INTENT);

        intent.putExtra("event", event);
        if(data != null) intent.putExtra("data", data);

        LocalBroadcastManager.getInstance(this).sendBroadcast(intent);
    }`,
      },
      {
        from: `    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if(intent != null && Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) {`,
        to: `    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "com.guichaguri.trackplayer.LX_MEDIA_ACTION".equals(intent.getAction())) {
            handleLxMediaAction(intent);
            return START_NOT_STICKY;
        }
        if(intent != null && Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) {`,
      },
    ],
  },
  {
    filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/metadata/MetadataManager.java',
    changes: [
      {
        from: `    private Action createAction(List<Integer> caps, long action, String title, int icon) {
        if(!caps.contains((int)action)) return null;

        return new Action(icon, title, MediaButtonReceiver.buildMediaButtonPendingIntent(service, action));
    }`,
        to: `    private Action createAction(List<Integer> caps, long action, String title, int icon) {
        if(!caps.contains((int)action)) return null;

        Intent actionIntent = new Intent("com.guichaguri.trackplayer.LX_MEDIA_ACTION");
        actionIntent.setPackage(service.getPackageName());
        actionIntent.putExtra("lx_media_action", action);
        int pendingFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        return new Action(icon, title, PendingIntent.getBroadcast(service, (int)action, actionIntent, pendingFlags));
    }`,
      },
      {
        // 已打过 r326（getService 版本）的 node_modules 迁移到 getBroadcast
        from: `    private Action createAction(List<Integer> caps, long action, String title, int icon) {
        if(!caps.contains((int)action)) return null;

        Intent actionIntent = new Intent(service, MusicService.class);
        actionIntent.setAction("com.guichaguri.trackplayer.LX_MEDIA_ACTION");
        actionIntent.putExtra("lx_media_action", action);
        int pendingFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        return new Action(icon, title, PendingIntent.getService(service, (int)action, actionIntent, pendingFlags));
    }`,
        to: `    private Action createAction(List<Integer> caps, long action, String title, int icon) {
        if(!caps.contains((int)action)) return null;

        Intent actionIntent = new Intent("com.guichaguri.trackplayer.LX_MEDIA_ACTION");
        actionIntent.setPackage(service.getPackageName());
        actionIntent.putExtra("lx_media_action", action);
        int pendingFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        return new Action(icon, title, PendingIntent.getBroadcast(service, (int)action, actionIntent, pendingFlags));
    }`,
      },
    ],
  },
]

const patchFile = async({ filePath, changes }) => {
  const resolvedPath = path.join(rootPath, filePath)
  console.log(`[android] Patching ${filePath}`)
  const file = await fs.promises.readFile(resolvedPath, 'utf8')
  const eol = file.includes('\r\n') ? '\r\n' : '\n'
  let normalizedFile = file.replace(/\r\n/g, '\n')
  const originalFile = normalizedFile

  for (const { from, to } of changes) {
    if (normalizedFile.includes(to)) continue
    if (!normalizedFile.includes(from)) continue
    normalizedFile = normalizedFile.replace(from, to)
  }

  if (normalizedFile != originalFile) await fs.promises.writeFile(resolvedPath, normalizedFile.replace(/\n/g, eol))
}

const ensureFileContent = async({ filePath, content }) => {
  const resolvedPath = path.join(rootPath, filePath)
  console.log(`[android] Ensuring ${filePath}`)
  await fs.promises.mkdir(path.dirname(resolvedPath), { recursive: true })
  const file = await fs.promises.readFile(resolvedPath, 'utf8').catch(() => '')
  const eol = file.includes('\r\n') ? '\r\n' : '\n'
  const normalizedFile = file.replace(/\r\n/g, '\n')
  const normalizedContent = content.replace(/\r\n/g, '\n')
  if (normalizedFile == normalizedContent) return
  await fs.promises.writeFile(resolvedPath, normalizedContent.replace(/\n/g, eol))
}

;(async() => {
  for (const target of patchTargets) {
    try {
      await patchFile(target)
    } catch (err) {
      console.error(`[android] Patch ${target.filePath} failed: ${err.message}`)
    }
  }
  try {
    await ensureFileContent({
      filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/LXAudioSession.java',
      content: lxAudioSessionSource,
    })
    await ensureFileContent({
      filePath: 'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/LXSoundEffectAudioProcessor.java',
      content: lxSoundEffectAudioProcessorSource,
    })
  } catch (err) {
    console.error(`[android] Ensure sound effect sources failed: ${err.message}`)
  }
  console.log('\n[android] Dependencies patch finished.\n')
})()
