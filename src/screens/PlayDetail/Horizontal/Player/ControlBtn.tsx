import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
// import { useIsPlay } from '@/store/player/hook'
import { playNext, playPrev, togglePlay } from '@/core/player/player'
// import { scaleSizeW } from '@/utils/pixelRatio'
import { useIsPlay } from '@/store/player/hook'
import { BTN_WIDTH } from '../MoreBtn/Btn'
import { useButtonRadius } from '@/utils/buttonRadius'

// const WIDTH = scaleSizeW(48)

const PrevBtn = ({ size }: { size: number }) => {
  const theme = useTheme()
  const buttonRadius = useButtonRadius()
  const handlePlayPrev = () => {
    void playPrev()
  }
  return (
    <TouchableOpacity
      style={[{ ...styles.cotrolBtn, width: size, height: size }, { borderRadius: buttonRadius(size) /* 「按钮圆角」：按钮自身边长 = size（按容器高/宽动态计算的正方形控制键） */ }]}
      activeOpacity={0.5}
      onPress={handlePlayPrev}
    >
      <Icon name="prevMusic" color={theme['c-button-font']} rawSize={size * 0.7} />
    </TouchableOpacity>
  )
}
const NextBtn = ({ size }: { size: number }) => {
  const theme = useTheme()
  const buttonRadius = useButtonRadius()
  const handlePlayNext = () => {
    void playNext()
  }
  return (
    <TouchableOpacity
      style={[{ ...styles.cotrolBtn, width: size, height: size }, { borderRadius: buttonRadius(size) /* 「按钮圆角」：按钮自身边长 = size（按容器高/宽动态计算的正方形控制键） */ }]}
      activeOpacity={0.5}
      onPress={handlePlayNext}
    >
      <Icon name="nextMusic" color={theme['c-button-font']} rawSize={size * 0.7} />
    </TouchableOpacity>
  )
}

const TogglePlayBtn = ({ size }: { size: number }) => {
  const theme = useTheme()
  const isPlay = useIsPlay()
  const buttonRadius = useButtonRadius()
  return (
    <TouchableOpacity
      style={[{ ...styles.cotrolBtn, width: size, height: size }, { borderRadius: buttonRadius(size) /* 「按钮圆角」：按钮自身边长 = size（按容器高/宽动态计算的正方形控制键） */ }]}
      activeOpacity={0.5}
      onPress={togglePlay}
    >
      <Icon name={isPlay ? 'pause' : 'play'} color={theme['c-button-font']} rawSize={size * 0.7} />
    </TouchableOpacity>
  )
}

// 与 lx-music-mobile-1.9.4-master 横屏控制按钮尺寸保持一致：
// 按钮边长 = BTN_WIDTH * 1.1，图标 = 边长 * 0.7（1.9.4 的实测 height 项最终也收敛到该最小尺寸）。
const MIN_SIZE = BTN_WIDTH * 1.1
export default () => {
  const size = MIN_SIZE
  return (
    <View style={{ ...styles.content, gap: size * 0.5 }}>
      <PrevBtn size={size} />
      <TogglePlayBtn size={size} />
      <NextBtn size={size} />
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    paddingVertical: 10,
    gap: 22,
    // backgroundColor: 'rgba(0,0,0,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cotrolBtn: {
    justifyContent: 'center',
    alignItems: 'center',

    // backgroundColor: '#ccc',
    // marginLeft: 10,
  },
})
