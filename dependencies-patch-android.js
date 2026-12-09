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
