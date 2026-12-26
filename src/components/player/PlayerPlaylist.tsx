import { forwardRef, useImperativeHandle, useRef, useState, useEffect, useCallback, useMemo } from 'react'
import AnimatedSlideUpPanel, { type AnimatedSlideUpPanelType } from '@/components/common/AnimatedSlideUpPanel'
import { useI18n } from '@/lang'
import { FlatList, View, TouchableOpacity } from 'react-native'
import Text from '@/components/common/Text'
import { useTheme } from '@/store/theme/hook'
import playerState from '@/store/player/state'
import listState from '@/store/list/state'
import { usePlayerMusicInfo, useTempPlayList, usePlayInfo } from '@/store/player/hook'
import { createStyle, toast } from '@/utils/tools'
import { scaleSizeH } from '@/utils/pixelRatio'
import { useButtonRadius } from '@/utils/buttonRadius'
import { LIST_ITEM_HEIGHT, LIST_IDS } from '@/config/constant'
import MusicAddModal, { type MusicAddModalType } from '@/components/MusicAddModal'
import { useSettingValue } from '@/store/setting/hook'
import { useSafeAreaBottom } from '@/store/common/hook'
import { downloadMusic } from '@/core/download'
import { addTempPlayList, playTempListAt, playCurrentListAt, removeTempPlayList } from '@/core/player/tempPlayList'
import { getList } from '@/core/player/playInfo'
import { removeListMusics } from '@/core/list'
import { Icon } from '@/components/common/Icon.tsx'

import OnlineListItem from '@/components/OnlineList/ListItem'
import ListMenu, { type ListMenuType, type Position, type SelectInfo } from '@/components/OnlineList/ListMenu'
import {
  handleDislikeMusic,
  handleLikeMusic,
  handleTxLikeMusic,
  handleKgLikeMusic,
  handleShowAlbumDetail,
  handleShowArtistDetail,
} from '@/components/OnlineList/listAction'
import commonState from '@/store/common/state'
import SimilarSongsModal, { type SimilarSongsModalType } from '@/components/SimilarSongsModal'

export interface PlayerPlaylistType {
  show: () => void
}

// AnimatedSlideUpPanel 的面板高度固定为窗口高度的 50%（见其 styles.panel）

const getMusicId = (item: LX.Player.PlayMusic) => ('progress' in item ? item.metadata.musicInfo.id : item.id)

// 让第 index 行落在视口正中所需的滚动偏移：行高/总高按固定行高（与 getItemLayout 同源）算，
// 视口高用 FlatList onLayout 实测值；夹在 [0, 最大可滚偏移] 内，短列表不超滚。
const getCenteredOffset = (index: number, listHeight: number, count: number, bottomPad: number) => {
  const itemHeight = scaleSizeH(LIST_ITEM_HEIGHT)
  if (index < 0 || listHeight <= 0 || itemHeight <= 0 || count <= 0) return 0
  const totalHeight = count * itemHeight + bottomPad
  const maxOffset = Math.max(0, totalHeight - listHeight)
  const offset = index * itemHeight + itemHeight / 2 - listHeight / 2
  return Math.round(Math.min(Math.max(0, offset), maxOffset) * 100) / 100
}

export default forwardRef<PlayerPlaylistType, {}>((props, ref) => {
  const panelRef = useRef<AnimatedSlideUpPanelType>(null)
  const flatListRef = useRef<FlatList<LX.Player.PlayMusic>>(null)
  const t = useI18n()
  const theme = useTheme()
  const buttonRadius = useButtonRadius()
  const playerMusicInfo = usePlayerMusicInfo()
  const tempPlayList = useTempPlayList()
  // 当前播放列表 id 必须通过 hook 订阅 playInfoChanged，不能直接读 playerState.playInfo：
  // 切「播放列表」本身（如歌单/专辑/歌手详情点「播放全部」，把播放列表换成临时列表）
  // 只改 playInfo，不产生列表内容事件；面板以前没订阅它，于是切换后面板仍停留在
  // 切换前那个列表的标题与歌曲上（表现为「点了某歌单的播放全部，播放列表面板里还是
  // 试听列表 / 上一个列表的歌」）。
  const playInfo = usePlayInfo()
  const playerListId = playInfo.playerListId
  // 【第 287 轮】面板打开时的当前播放行 / 实测视口高 / 首帧居中是否已落地。
  // 列表在定位落地前 opacity 0：用户看不到未居中的中间帧，也看不到到位后的补滚动
  // （旧实现 contentOffset 估算偏移 + 后续 scrollToOffset 各滚一次 = 进入约 1s 后列表动一下）。
  const [initialIndex, setInitialIndex] = useState(-1)
  const [shownPlayId, setShownPlayId] = useState<string | null>(null)
  const [listHeight, setListHeight] = useState(0)
  const [positioned, setPositioned] = useState(false)
  const centeredRef = useRef(false)
  const openTokenRef = useRef(0)
  const [isVisible, setIsVisible] = useState(false)
  const listMenuRef = useRef<ListMenuType>(null)
  const musicAddModalRef = useRef<MusicAddModalType>(null)
  const similarSongsModalRef = useRef<SimilarSongsModalType>(null)
  const isShowAlbumName = useSettingValue('list.isShowAlbumName')
  const isShowInterval = useSettingValue('list.isShowInterval')
  const showCover = useSettingValue('list.isShowCover')
  // 底部安全区：列表最后一行补 paddingBottom，避免被 Home 指示器 / iPad 底部区域遮挡
  const safeAreaBottom = useSafeAreaBottom()
  const rowInfo = useRef({ rowNum: undefined, rowWidth: '100%' } as const).current

  // 播放器面板展示当前播放队列：
  // 1. 当存在「稍后播放」队列时优先展示该队列；
  // 2. 否则展示当前播放列表，从当前歌曲位置开始。
  const isTempMode = useMemo(() => (tempPlayList ?? []).length > 0, [tempPlayList])

  // 面板标题需反映真实模式：临时队列显示「临时列表」，否则显示当前播放歌单名。
  // 原实现写死 list_name_temp，会让用户误以为展示当前歌单时也在「临时列表」中。
  // 依赖里必须带 playerListId：切播放列表时标题也要跟着换（原因见上面 playerListId 注释）。
  const title = useMemo(() => {
    if (isTempMode) return t('list_name_temp')
    if (playerListId === LIST_IDS.TEMP) return t('list_name_temp')
    if (playerListId === LIST_IDS.DEFAULT) return t('list_name_default')
    if (playerListId === LIST_IDS.LOVE) return t('list_name_love')
    if (playerListId === LIST_IDS.DOWNLOAD) return t('list_name_download')
    return listState.allList.find(l => l.id === playerListId)?.name ?? t('list_name_play')
  }, [isTempMode, t, playerListId])

  // 普通列表模式下，playlist 直接读 store 中的歌单数据（getListMusicSync）。
  // 该数据变化只通过 global.list_event 广播，不会触发组件重新计算，
  // 因此这里订阅相关事件，在当前播放列表被改动时强制刷新。
  const [listVersion, setListVersion] = useState(0)
  useEffect(() => {
    const handleListChange = async(changedListId: string) => {
      if (changedListId === playerState.playInfo.playerListId) setListVersion(v => v + 1)
    }
    const handleListIdsChange = async(changedListIds: string[]) => {
      if (playerState.playInfo.playerListId && changedListIds.includes(playerState.playInfo.playerListId)) {
        setListVersion(v => v + 1)
      }
    }
    global.list_event.on('list_music_remove', handleListChange)
    global.list_event.on('list_music_add', handleListChange)
    global.list_event.on('list_music_update_position', handleListChange)
    global.list_event.on('list_music_clear', handleListIdsChange)
    global.list_event.on('list_music_overwrite', handleListChange)
    return () => {
      global.list_event.off('list_music_remove', handleListChange)
      global.list_event.off('list_music_add', handleListChange)
      global.list_event.off('list_music_update_position', handleListChange)
      global.list_event.off('list_music_clear', handleListIdsChange)
      global.list_event.off('list_music_overwrite', handleListChange)
    }
  }, [])

  // playlist 的两类变化来源必须都在依赖里，否则面板会“卡”在旧列表上：
  // - listVersion：同一个播放列表的歌曲被改动（增删/清空/覆盖）时刷新；
  // - playerListId：播放列表本身被切换时刷新（切列表不一定改内容事件，见上面 playerListId 注释）；
  //   切到「临时列表」后，其内容由 overwrite 事件（此时 playerListId 已是临时列表）经 listVersion 刷新。
  const playlist = useMemo<LX.Player.PlayMusic[]>(() => {
    const tempItems = (tempPlayList ?? []).map(item => item.musicInfo)
    if (tempItems.length) return tempItems
    if (!playerListId) return []
    void listVersion
    return (getList(playerListId) as LX.Player.PlayMusic[])
  }, [tempPlayList, listVersion, playerListId])

  // 依赖必须列出，否则 ref 暴露的 show() 会永久闭包首次渲染的旧值。
  useImperativeHandle(ref, () => ({
    show() {
      // 面板隐藏时 AnimatedSlideUpPanel 直接 return null，FlatList 每次打开都是全新挂载。
      // initialScrollIndex 让首批渲染窗口直接落在当前行附近（有 getItemLayout，不必从第 0 行渲染）；
      // 真正的居中由 onLayout 实测视口高后一次性 scrollToOffset 完成（见下方 effect）。
      setShownPlayId(playerMusicInfo.id)
      setListHeight(0)
      setPositioned(false)
      centeredRef.current = false
      openTokenRef.current += 1
      setInitialIndex(playlist.findIndex(item => getMusicId(item) === playerMusicInfo.id))
      setIsVisible(true)
    },
  }), [playlist, playerMusicInfo.id])

  // 列表实测视口高（FlatList onLayout）→ 一次性把当前行落到视口正中，落地后列表才显形。
  const handleListLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    const h = Math.round(e.nativeEvent.layout.height)
    if (h > 0) setListHeight(h)
  }, [])

  useEffect(() => {
    if (!isVisible || listHeight <= 0 || centeredRef.current) return
    centeredRef.current = true
    const index = shownPlayId ? playlist.findIndex(item => getMusicId(item) === shownPlayId) : -1
    if (index < 0) {
      setPositioned(true)
      return
    }
    const offset = getCenteredOffset(index, listHeight, playlist.length, safeAreaBottom)
    const token = openTokenRef.current
    const apply = () => { flatListRef.current?.scrollToOffset({ offset, animated: false }) }
    // initialScrollIndex 的原生定位可能晚一拍落稳：连落两次再显形（列表此刻不可见，无闪烁）
    requestAnimationFrame(() => {
      if (openTokenRef.current !== token) return
      apply()
      requestAnimationFrame(() => {
        if (openTokenRef.current !== token) return
        apply()
        requestAnimationFrame(() => {
          if (openTokenRef.current !== token) return
          setPositioned(true)
        })
      })
    })
  }, [isVisible, listHeight, shownPlayId, playlist, safeAreaBottom])

  const { activeIndex, totalCount } = useMemo(() => {
    if (!playlist.length) return { activeIndex: -1, totalCount: 0 }

    const index = playlist.findIndex(item => getMusicId(item) === playerMusicInfo.id)
    return { activeIndex: index, totalCount: playlist.length }
  }, [playlist, playerMusicInfo.id])

  useEffect(() => {
    if (!isVisible) return
    panelRef.current?.setVisible(true)
  }, [isVisible])

  const handlePlay = useCallback((index: number) => {
    if (isTempMode) {
      playTempListAt(index)
      return
    }
    if (!playerListId) return
    playCurrentListAt(playerListId, index)
  }, [isTempMode, playerListId])

  const handleShowMenu = useCallback((musicInfo: LX.Music.MusicInfo, index: number, position: Position) => {
    const adaptedMusicInfo = {
      ...musicInfo,
      source: musicInfo.source as LX.OnlineSource,
      meta: {
        ...musicInfo.meta,
        qualitys: (musicInfo as LX.Music.MusicInfoOnline).meta.qualitys || [],
        _qualitys: (musicInfo as LX.Music.MusicInfoOnline).meta._qualitys || {},
      },
    } as LX.Music.MusicInfoOnline

    listMenuRef.current?.show({
      musicInfo: adaptedMusicInfo,
      index,
      single: true,
      selectedList: [],
    }, position)
  }, [])


  // 渲染项提取为稳定 useCallback：避免父组件其它状态变化重渲时，内联 renderItem
  // 每次重建函数引用导致所有可见 cell 重渲。依赖仅含低频项（切歌 id / 显示设置），
  // 进度 tick 不进依赖，避免每帧重建；切歌时 playerMusicInfo.id 变化触发高亮刷新。
  const renderItem = useCallback(({ item, index }: { item: LX.Player.PlayMusic, index: number }) => {
    const originalMusicInfo = ('progress' in item ? item.metadata.musicInfo : item)

    const renderableMusicInfo: LX.Music.MusicInfoOnline = {
      ...originalMusicInfo,
      id: originalMusicInfo.id,
      name: originalMusicInfo.name,
      singer: originalMusicInfo.singer,
      source: originalMusicInfo.source as LX.OnlineSource,
      interval: originalMusicInfo.interval,
      alias: originalMusicInfo.alias || null,
      artists: originalMusicInfo.artists || [],
      meta: {
        ...originalMusicInfo.meta,
        songId: originalMusicInfo.meta.songId,
        picUrl: originalMusicInfo.meta.picUrl,
        albumName: originalMusicInfo.meta.albumName,
        qualitys: (originalMusicInfo as LX.Music.MusicInfoOnline).meta.qualitys || [],
        _qualitys: (originalMusicInfo as LX.Music.MusicInfoOnline).meta._qualitys || {},
        fee: (originalMusicInfo as LX.Music.MusicInfoOnline).meta.fee ?? 0,
        originCoverType: (originalMusicInfo as LX.Music.MusicInfoOnline).meta.originCoverType ?? 0,
      },
    } as LX.Music.MusicInfoOnline

    const listIdForIcon = playerState.playMusicInfo.listId ?? undefined

    return (
      <OnlineListItem
        item={renderableMusicInfo}
        index={index}
        onPress={() => { handlePlay(index) }}
        onLongPress={() => {}}
        onShowMenu={(musicInfo, index, position) => {
          handleShowMenu(originalMusicInfo, index, position)
        }}
        selectedList={[]}
        playingId={playerMusicInfo.id}
        rowInfo={rowInfo}
        isShowAlbumName={isShowAlbumName}
        isShowInterval={isShowInterval}
        listId={listIdForIcon ?? undefined}
        showCover={showCover}
        // 【第 293 轮】音质小标左侧补平台简称（KG 24bit 庄心妍 · 好可惜）
        showSourceAbbr
        hideMenu={false}
      />
    )
  }, [playerMusicInfo?.id, isShowAlbumName, isShowInterval, showCover, rowInfo, handlePlay, handleShowMenu])

  const getItemLayout = useCallback((data: any, index: number) => ({
    length: scaleSizeH(LIST_ITEM_HEIGHT),
    offset: scaleSizeH(LIST_ITEM_HEIGHT) * index,
    index,
  }), [])

  // 缓存容器样式：直接写字面量会每次渲染生成新对象，触发 FlatList 重复布局
  const listContentStyle = useMemo(() => ({ paddingBottom: safeAreaBottom }), [safeAreaBottom])

  const onAdd = (info: SelectInfo) => {
    musicAddModalRef.current?.show({
      musicInfo: info.musicInfo,
      isMove: false,
      listId: playerState.playMusicInfo.listId!,
    })
  }

  const onPlayLater = (info: SelectInfo) => {
    addTempPlayList([{
      listId: playerState.playMusicInfo.listId!,
      musicInfo: info.musicInfo,
      isTop: true,
    }])
    toast('已添加到下一首播放')
  }

  const onDownload = (info: SelectInfo) => {
    downloadMusic(info.musicInfo)
  }

  const onArtistDetail = (info: SelectInfo) => {
    requestAnimationFrame(() => {
      handleShowArtistDetail(commonState.componentIds[commonState.componentIds.length - 1]?.id, info.musicInfo)
      panelRef.current?.setVisible(false)
    })
  }

  const onAlbumDetail = (info: SelectInfo) => {
    requestAnimationFrame(() => {
      handleShowAlbumDetail(commonState.componentIds[commonState.componentIds.length - 1]?.id, info.musicInfo)
      panelRef.current?.setVisible(false)
    })
  }

  const onSimilarSongs = (info: SelectInfo) => {
    panelRef.current?.setVisible(false)
    similarSongsModalRef.current?.show(info.musicInfo)
  }

  const onLike = (info: SelectInfo) => {
    if (info.musicInfo.source === 'wy') {
      handleLikeMusic(info.musicInfo as LX.Music.MusicInfoOnline)
    } else if (info.musicInfo.source === 'tx') {
      handleTxLikeMusic(info.musicInfo as LX.Music.MusicInfoOnline)
    } else if (info.musicInfo.source === 'kg') {
      handleKgLikeMusic(info.musicInfo as LX.Music.MusicInfoOnline)
    }
  }

  const onRemove = useCallback((info: SelectInfo) => {
    if (isTempMode) {
      removeTempPlayList(info.index)
    } else {
      const listId = playerState.playInfo.playerListId
      if (listId) void removeListMusics(listId, [info.musicInfo.id])
    }
  }, [isTempMode])

  const handlePanelHide = () => {
    setIsVisible(false)
  }

  return (
    <>
      <AnimatedSlideUpPanel ref={panelRef} onHide={handlePanelHide}>
        <View style={{ ...styles.panelContent, backgroundColor: theme['c-content-background'] }}>
          <View style={{ ...styles.header, borderBottomColor: theme['c-border-background'] }}>
            <View style={styles.headerTitleContainer}>
              <Text style={styles.panelTitle}>{title}</Text>
              {activeIndex > -1 && (
                <Text style={styles.countText} size={12} color={theme['c-font-label']}>
                  {activeIndex + 1} / {totalCount}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={() => panelRef.current?.setVisible(false)}
              // 关闭图标按钮可见高度 ≈ 44（14 号图标 + 上下 padding 15×2）
              style={[styles.closeButton, { borderRadius: buttonRadius(44) }]}>
              <Icon name="close" size={14} color={theme['c-font-label']} />
            </TouchableOpacity>
          </View>
          <FlatList
            ref={flatListRef}
            style={[styles.list, { opacity: positioned ? 1 : 0 }]}
            data={playlist}
            renderItem={renderItem}
            keyExtractor={(item, index) => 'progress' in item ? item.id : item.id + index}
            initialNumToRender={10}
            // 限制渲染窗口 + 离屏行视图摘除（iOS 滚动掉帧主杠杆；getItemLayout + 稳定 key 下回挂安全）
            windowSize={5}
            maxToRenderPerBatch={20}
            removeClippedSubviews={true}
            updateCellsBatchingPeriod={50}
            getItemLayout={getItemLayout}
            // 首批渲染窗口围绕当前播放行（getItemLayout 已给行高）；居中与显形见 onLayout / positioned
            initialScrollIndex={initialIndex >= 0 ? initialIndex : undefined}
            onLayout={handleListLayout}
            contentContainerStyle={listContentStyle}
          />
        </View>
      </AnimatedSlideUpPanel>

      <ListMenu
        ref={listMenuRef}
        listId={isTempMode ? undefined : (playerState.playInfo.playerListId ?? undefined)}
        onPlay={() => {}}
        onPlayLater={onPlayLater}
        onAdd={onAdd}
        onDownload={onDownload}
        onDislikeMusic={selectInfo => { void handleDislikeMusic(selectInfo.musicInfo) }}
        onArtistDetail={onArtistDetail}
        onAlbumDetail={onAlbumDetail}
        onSimilarSongs={onSimilarSongs}
        onLike={onLike}
        onRemove={onRemove}
      />
      <MusicAddModal ref={musicAddModalRef} />
      <SimilarSongsModal ref={similarSongsModalRef} />
    </>
  )
})

const styles = createStyle({
  panelContent: {
    flex: 1,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 15,
  },
  panelTitle: {
    paddingVertical: 15,
    // paddingLeft: 15,
    fontSize: 14,
  },
  countText: {
    marginLeft: 8,
    paddingBottom: 1,
  },
  closeButton: {
    padding: 15,
  },
  list: {
    flex: 1,
  },
})
