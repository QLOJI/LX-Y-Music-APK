import { memo, useEffect, useState } from 'react'
import { View, AppState, Dimensions, Platform, PixelRatio } from 'react-native'
import { screenkeepAwake, screenUnkeepAwake, getCutoutLeftPx } from '@/utils/nativeModules/utils'
import StatusBar from '@/components/common/StatusBar'
import MoreBtn from './MoreBtn'
import Header from './components/Header'
import { setComponentId } from '@/core/common'
import { COMPONENT_IDS } from '@/config/constant'
import PageContent from '@/components/PageContent'
import commonState, { type InitState as CommonState } from '@/store/common/state'

import Pic from './Pic'
// import ControlBtn from './ControlBtn'
import Lyric from './Lyric'
import Player from './Player'
import AudioVisualizer from '../components/AudioVisualizer'
import { createStyle } from '@/utils/tools'
import { marginLeftRaw } from './constant'
import { useStatusbarHeight } from '@/store/common/hook'
import { useSettingValue } from '@/store/setting/hook'
import { useLandscapeLayout } from '@/utils/landscapeLayout'

const useCutoutLeft = () => {
  const [cutoutLeftDp, setCutoutLeftDp] = useState(() => {
    if (Platform.OS === 'ios') return 0
    const screen = Dimensions.get('screen')
    const win = Dimensions.get('window')
    return Math.max(0, screen.width - win.width)
  })

  useEffect(() => {
    if (Platform.OS === 'ios') return
    const update = () => {
      void getCutoutLeftPx().then((px: number) => {
        setCutoutLeftDp(px > 0 ? Math.round(px / PixelRatio.get()) : 0)
      })
    }
    update()
    const sub = Dimensions.addEventListener('change', update)
    return () => { sub?.remove() }
  }, [])

  return cutoutLeftDp
}

export default memo(({ componentId }: { componentId: string }) => {
  const statusBarHeight = useStatusbarHeight()
  const isLandscapeStretch = useSettingValue('theme.isLandscapeStretch')
  const layout = useLandscapeLayout()
  const rawCutoutLeft = useCutoutLeft()
  const cutoutLeft = isLandscapeStretch ? 0 : rawCutoutLeft
  // 【第 286 轮】安卓把大歌词列表挂载延后 150ms（同竖屏 LyricPage 第 219 轮）：整首歌词行
  // 首帧同步渲染是横屏首帧最重的一块，挪出 push 首帧，进详情页不再闪一下空白页。iOS 首帧即挂。
  const [lyricReady, setLyricReady] = useState(Platform.OS !== 'android')
  useEffect(() => {
    if (lyricReady) return
    const timer = setTimeout(() => { setLyricReady(true) }, 150)
    return () => { clearTimeout(timer) }
  }, [lyricReady])

  useEffect(() => {
    setComponentId(COMPONENT_IDS.playDetail, componentId)
    screenkeepAwake()
    let appstateListener = AppState.addEventListener('change', (state) => {
      switch (state) {
        case 'active':
          if (!(commonState.componentIds as any).comment) screenkeepAwake()
          break
        case 'background':
          screenUnkeepAwake()
          break
      }
    })

    const handleComponentIdsChange = (ids: CommonState['componentIds']) => {
      if ((ids as any).comment) screenUnkeepAwake()
      else if (AppState.currentState == 'active') screenkeepAwake()
    }

    global.state_event.on('componentIdsUpdated', handleComponentIdsChange)

    return () => {
      global.state_event.off('componentIdsUpdated', handleComponentIdsChange)
      appstateListener.remove()
      screenUnkeepAwake()
    }
  }, [componentId])

  const content = (
    <>
      <AudioVisualizer />
      <View style={{ ...styles.container, paddingTop: statusBarHeight }}>
        <View style={{ ...styles.left, width: `${layout.leftRatio * 100}%`, marginLeft: cutoutLeft }}>
          <Header componentId={componentId} />
          <View style={styles.leftContent}>
            <MoreBtn />
            <Pic componentId={componentId} />
          </View>
          <Player />
          {/* <View style={styles.controlBtn} nativeID="pageIndicator">
            <MoreBtn />
            <ControlBtn />
          </View> */}
        </View>
        <View style={{ ...styles.right, width: `${layout.rightRatio * 100}%`, maxWidth: Number.isFinite(layout.lyricMaxWidth) ? layout.lyricMaxWidth : undefined }}>
          {lyricReady ? <Lyric /> : null}
        </View>
      </View>
    </>
  )
  // 安卓去掉嵌套的第二个 PageContent（外层 PlayDetail/index.tsx 已套带 backgroundFadeIn 的那层）：
  // 嵌套层会再解码/模糊一遍整屏背景、多挂一个 SizeView，安卓首帧更慢。iOS 维持参考工程结构。
  if (Platform.OS !== 'android') return <PageContent><StatusBar />{content}</PageContent>
  return content
})

const styles = createStyle({
  container: {
    flex: 1,
    flexDirection: 'row',
  },
  left: {
    flex: 1,
    width: '45%',
    paddingBottom: 10,
    // backgroundColor: 'rgba(0,0,0,0.1)',
  },
  leftContent: {
    flex: 1,
    marginLeft: marginLeftRaw,
    justifyContent: 'center',
    position: 'relative',
  },
  miniLyricContainer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  right: {
    width: '55%',
    flexGrow: 0,
    flexShrink: 0,
  },
  controlBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // backgroundColor: '#eee',
  },
})
