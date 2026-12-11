import { TouchableOpacity } from 'react-native'
import { Icon } from '@/components/common/Icon'
import { useIsPlay } from '@/store/player/hook'
import { useTheme } from '@/store/theme/hook'
import { useSettingValue } from '@/store/setting/hook'
import { applyOpacity } from '@/utils/colorOpacity'
import { playNext, playPrev, togglePlay } from '@/core/player/player'
import { useButtonRadius } from '@/utils/buttonRadius'
import { createStyle } from '@/utils/tools'
import { useHorizontalMode } from '@/utils/hooks'

const BTN_SIZE = 24
const handlePlayPrev = () => {
  void playPrev()
}
const handlePlayNext = () => {
  void playNext()
}

const PlayPrevBtn = () => {
  const theme = useTheme()
  const buttonRadius = useButtonRadius()

  return (
    <TouchableOpacity style={[styles.cotrolBtn, { borderRadius: buttonRadius(40) }]} activeOpacity={0.5} onPress={handlePlayPrev}>
      {/* 与下一首保持同色：统一用主色 c-primary-font，避免上一首显得像次要信息。 */}
      <Icon name="prevMusic" color={theme['c-primary-font']} size={BTN_SIZE} />
    </TouchableOpacity>
  )
}

const PlayNextBtn = () => {
  const theme = useTheme()
  const buttonRadius = useButtonRadius()

  return (
    <TouchableOpacity style={[styles.cotrolBtn, { borderRadius: buttonRadius(40) }]} activeOpacity={0.5} onPress={handlePlayNext}>
      {/* 2026-10-02（用户第 5 条）：下一首图标由正文色 c-font 改为主色 c-primary-font，
          与播放/暂停按钮的三角图标**同一个色值**（主题映射里
          c-primary-font = themeColors['c-primary']，也正是设置页
          「LX-Y Music 字体大小预览」用的那个颜色）。原先两枚图标一灰一主色，
          在迷你播放器里「下一首」看上去像次要信息。
          注：上一首（PlayPrevBtn）只在横屏出现，用户本次只点名「下一首」，故保持不变。 */}
      <Icon name="nextMusic" color={theme['c-primary-font']} size={BTN_SIZE} />
    </TouchableOpacity>
  )
}

const TogglePlayBtn = () => {
  const isPlay = useIsPlay()
  const theme = useTheme()
  const buttonOpacity = useSettingValue('theme.buttonOpacity')

  return (
    <TouchableOpacity
      // 播放/暂停键＝「收藏歌单」按钮同一套配色（2026-10-01 需求）：
      //   底色 淡灰 c-primary-background、图标 c-primary-font（= 收藏歌单的文字色）。
      //
      // 底色随「按钮透明度」淡出：只改颜色 alpha，不用容器 opacity（会把图标一起变淡）。
      // 形状固定为正圆（styles.playButton 的 borderRadius:999，RN 会夹到 min(宽,高)/2）：
      // 此前用行内 borderRadius: buttonRadius(40) 覆盖，而「按钮圆角」默认 0 ⇒ 播放键被压成
      // **方形**（用户报的「播放/暂停按钮是方形的，改成圆形」）。播放键是标志性圆钮，不跟随该设置。
      style={{
        ...styles.cotrolBtn,
        ...styles.playButton,
        backgroundColor: applyOpacity(theme['c-primary-background'], buttonOpacity),
      }}
      activeOpacity={0.5}
      onPress={togglePlay}
    >
      <Icon
        name={isPlay ? 'pause' : 'play'}
        color={theme['c-primary-font']}
        size={18}
      />
    </TouchableOpacity>
  )
}

export default () => {
  const isHorizontalMode = useHorizontalMode()
  return (
    <>
      {/* <TouchableOpacity activeOpacity={0.5} onPress={toggleNextPlayMode}>
        <Text style={{ ...styles.cotrolBtn }}>
          <Icon name={playModeIcon} style={{ color: theme.secondary10 }} size={18} />
        </Text>
      </TouchableOpacity>
    */}
      {/* {btnPrev} */}
      {isHorizontalMode ? <PlayPrevBtn /> : null}
      <TogglePlayBtn />
      <PlayNextBtn />
    </>
  )
}

const styles = createStyle({
  cotrolBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButton: {
    borderRadius: 999,
    // 左右对称留白（各 8）：让播放/暂停按钮恰好居中于「上一首 / 下一首」之间。
    // 旧写法只给了 marginRight，导致它与上一首贴齐、与下一首隔开，视觉上偏右。
    marginHorizontal: 8,
  },
})
