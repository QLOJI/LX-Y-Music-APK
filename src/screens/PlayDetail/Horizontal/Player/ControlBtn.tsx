import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
// import { useIsPlay } from '@/store/player/hook'
import { playNext, playPrev, togglePlay } from '@/core/player/player'
// import { scaleSizeW } from '@/utils/pixelRatio'
import { useIsPlay } from '@/store/player/hook'
import { useWindowSize } from '@/utils/hooks'
import { useLandscapeLayout, getLeftWidth } from '@/utils/landscapeLayout'
import { marginLeft } from '../constant'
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
      <Icon name="prevMusic" color={theme['c-button-font']} rawSize={size * 0.75} />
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
      <Icon name="nextMusic" color={theme['c-button-font']} rawSize={size * 0.75} />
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
      <Icon name={isPlay ? 'pause' : 'play'} color={theme['c-button-font']} rawSize={size * 0.75} />
    </TouchableOpacity>
  )
}

const MIN_SIZE = BTN_WIDTH * 1.5
export default () => {
  const { width: winWidth } = useWindowSize()
  const layout = useLandscapeLayout()
  // 用**窗口 / 布局档位**（进入详情页、转场过程中恒定不变）推导按钮尺寸，而不是实测「内容行」
  // 高度：内容行高度由按钮自身撑出，size ↔ height 会形成反馈环 —— 挂载时逐帧长大直到收敛，
  // 肉眼看到的就是「进入播放详情页时上一首/播放/下一首按钮放大一下」。窗口尺寸恒定 ⇒
  // 首帧即终值、大小不变。宽度直接取左半区可用宽（与原先实测的 width 同源）。
  const leftWidth = getLeftWidth(winWidth, layout)
  const available = Math.max(leftWidth - marginLeft, 1)
  // 适当缩小按钮：宽度限制收紧到 38%（高度项已去掉，避免与按钮自身形成反馈）
  const size = Math.max(
    Math.round(available * 0.52 * 0.38 * global.lx.fontSize),
    MIN_SIZE,
  )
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
