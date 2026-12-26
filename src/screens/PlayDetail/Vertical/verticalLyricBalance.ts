import { scaleSizeH, scaleSizeW } from '@/utils/pixelRatio'

// 小歌词上下居中：SongInfo.marginBottom（小歌词顶边到专辑名）与「页底留白 + 小歌词底边到下载图标」
// 取同一值。后半段逐项镜像 PlayerNew 的 paddingTop、FeatureBtns 的 paddingVertical 与按钮内图标居中留白。
const SMALL_WINDOW_HEIGHT = 700

export const getMiniLyricVerticalBalance = (winHeight: number) => {
  const isSmallWindow = winHeight < SMALL_WINDOW_HEIGHT
  const btnSize = scaleSizeW(42)
  const btnHeight = scaleSizeH(btnSize)
  const iconInset = Math.max((btnHeight - btnSize * 0.55) / 2, 0)
  const playerPaddingTop = Math.max(Math.round(winHeight * 0.006), 4)
  const featurePaddingTop = isSmallWindow ? 6 : scaleSizeH(8)
  const belowLyric = playerPaddingTop + featurePaddingTop + iconInset
  if (isSmallWindow) {
    return { bottomPadding: 0, songInfoMarginBottom: Math.round(belowLyric * 100) / 100 }
  }
  // 原来的「marginBottom 18 + 页底留白 12」总额不变（信息块、封面区间位置不动），只重新分配给小歌词上下留白
  const budget = scaleSizeH(18) + 12
  const bottomPadding = Math.max(0, Math.round((budget - belowLyric) / 2))
  return {
    bottomPadding,
    songInfoMarginBottom: Math.round((belowLyric + bottomPadding) * 100) / 100,
  }
}
