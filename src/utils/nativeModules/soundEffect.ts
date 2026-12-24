import { NativeModules, Platform } from 'react-native'
import type { SoundEffectConfig } from '@/plugins/player/soundEffect/types'

export interface NativeEqualizerConfig {
  enabled: boolean
  gains: number[]
}

interface NativeSoundEffectModule {
  updateConfig?: (config: SoundEffectConfig) => Promise<void>
  updateEqualizerConfig?: (config: NativeEqualizerConfig) => Promise<void>
  setVisualizerOutputGain?: (gain: number) => void
}

const SoundEffectModule = NativeModules.SoundEffectModule as NativeSoundEffectModule | undefined
const TrackPlayerModule = NativeModules.TrackPlayerModule as {
  setPitch?: (pitch: number) => Promise<void>
} | undefined

export const isSoundEffectSupported = (Platform.OS == 'ios' || Platform.OS == 'android') &&
  (typeof SoundEffectModule?.updateConfig == 'function' || typeof SoundEffectModule?.updateEqualizerConfig == 'function')

/** 【第 278 轮·Android】可视化输出增益：渐入/渐出期间频谱柱随输出音量同步变化（对齐 iOS _visualizerOutputGain） */
export const setNativeVisualizerOutputGain = (gain: number) => {
  if (Platform.OS != 'android' || typeof SoundEffectModule?.setVisualizerOutputGain != 'function') return
  try {
    SoundEffectModule.setVisualizerOutputGain(Math.min(Math.max(Number.isFinite(gain) ? gain : 1, 0), 1))
  } catch {}
}

export const updateNativeSoundEffectConfig = async(config: SoundEffectConfig) => {
  if (!isSoundEffectSupported) return
  if (Platform.OS == 'android' && typeof TrackPlayerModule?.setPitch == 'function') {
    await TrackPlayerModule.setPitch(config.pitchShifter.playbackRate).catch(() => {})
  }
  if (typeof SoundEffectModule?.updateConfig == 'function') {
    return SoundEffectModule.updateConfig(config)
  }
  return SoundEffectModule?.updateEqualizerConfig?.(config.equalizer)
}

export const updateNativeEqualizerConfig = async(config: NativeEqualizerConfig) => {
  return updateNativeSoundEffectConfig({
    equalizer: config,
    convolution: {
      fileName: '',
      assetUri: '',
      enabled: false,
      mainGain: 10,
      sendGain: 0,
    },
    panner: {
      enabled: false,
      soundR: 5,
      speed: 25,
    },
    pitchShifter: {
      playbackRate: 1,
    },
  })
}
