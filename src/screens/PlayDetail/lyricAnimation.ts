// screens/PlayDetail/lyricAnimation.ts
//
// 播放详情页（大歌词 / 小歌词 / 手动定位浮层）动效时长的**单一来源**。
// 新增歌词相关动画请引用本文件，不要再内联数字。
//
// 【本轮口径】完全对齐参考工程 lx-music-desktop-2.12.7：
//   · 进入播放详情页 / 歌词页：列表从第一行起，easeInOutQuad **300ms** 滑到当前行（上升动画）。
//   · 播放中连续换行（diff==1）：默认 isDelayScroll=true —— 先停留 **600ms**，再 **600ms** 滑到新行。
//   · 跳变 / seek / 首次定位：立即 **300ms** 滑到目标行。
//   参考实现见 REF src/renderer/utils/compositions/useLyric.js（scrollLine / handleScrollLrc）
//   与 REF src/common/utils/renderer.ts（easeInOutQuad）。

import { designMotion } from '@/theme/DesignTokens'

/** 曲线：与 REF `src/common/utils/renderer.ts` 的 easeInOutQuad 完全同一条（p∈[0,1]）。 */
export const easeInOutQuad = (p: number) =>
  p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2

/**
 * 进入歌词页的「上升动画」时长：REF 挂载歌词面板后 `handleScrollLrc()` 默认 300ms，
 * 列表从第一行（scrollTop 0）缓动到当前行。本工程竖屏 / 横屏大歌词共用。
 */
export const LYRIC_ENTRY_GLIDE_MS = 300

/**
 * 入场上升「从第一行开始」的最大当前行索引：当前行在前 N 行内时，列表从第 1 行
 * （偏移 0）起、明显向上滑到当前行；超过 N 行（歌已过半）就**省略从头**，改从目标
 * 上方几行起滑 —— 否则整首歌一次性飞过去，视觉距离太长、动画显得又长又乱。
 */
export const ENTRY_FROM_HEAD_MAX_LINES = 8

/** 省略「从头」时，入场上升从目标上方约这么多行处起滑（距离短、只做一次干净的上升）。 */
export const ENTRY_APPROACH_LINES = 3

/**
 * 连续换行（diff==1）后的「停留」时长。
 *
 * 【2026-12-12 修复】桌面 REF 默认 isDelayScroll=true 时是 600ms 停留 + 600ms 滑行，
 * 但实测（真机反馈「歌词没滚到当前行」）：短句快歌在一段 600ms 停留里会连走好几行，
 * 列表却纹丝不动，观感就是高亮行一直被"甩在下面"；暂停恰好落在停留/滑行里还会冻住。
 * 所以这里取 **0**（对应 REF isDelayScroll=false 的「立即起滑」语义），滑行时长仍按
 * 桌面的 600ms（LINE_CHANGE_GLIDE_MS）——响应立刻、滑动速度对齐桌面，两不误。
 * 想恢复桌面的延迟滚动，把它改回 600 即可。
 */
export const LINE_CHANGE_HOLD_MS = 0

/**
 * 连续换行的滑行时长（REF `handleScrollLrc(600)`）。横竖屏两个大歌词共用。
 * 注意：手动停手回位仍用 RETURN_TO_ACTIVE_MS，不跟换行同速。
 */
export const LINE_CHANGE_GLIDE_MS = 600

/**
 * 非连续跳变（seek / 恢复首帧未知态 / 跳转）的滑行时长：REF `handleScrollLrc()` 默认 300ms。
 */
export const LINE_CHANGE_JUMP_MS = 300

/** 手动拖动歌词结束、停手多久后自动回位并隐藏定位浮层。 */
export const IDLE_RETURN_MS = 1500

/**
 * 大歌词「双击跳转播放」的判定窗口（ms）。
 *
 * 用户报「单击歌词就跳转播放」是误触来源，要求取消单击跳转：要么只留浮层右侧的播放三角，
 * 要么改成双击才跳。定案是**双击**（三角按钮保留原样，两条路都在）。
 * 窗口取 300：iOS 系统双击手势的常用判定值；两次点击必须落在**同一行**且间隔 < 300ms
 * 才算一次双击，间隔超时或换行点击都按「新的第一次」重新计时。
 *
 * 这不是动画时长，但和上面几个常量一样是「歌词交互的全局单一来源」：
 * 竖屏 / 横屏两个大歌词共用本值，改一处两边同步（同 RETURN_TO_ACTIVE_MS 的口径）。
 * 小歌词（MiniLyric）**不参与**：它的单击是「切到歌词页」。
 */
export const LYRIC_DOUBLE_TAP_MS = 300

/** 定位浮层（虚线 + 时间 + 播放三角）显隐的淡入淡出时长。 */
export const OVERLAY_FADE_MS = designMotion.quick

/**
 * 手动停手回位 / 小歌词跟随的时长（与换行滑行分开：换行走 LINE_CHANGE_GLIDE_MS）。
 * 保留原 400：这属于拖动后的回位，不是桌面换行节奏，用户未要求改动。
 */
export const RETURN_TO_ACTIVE_MS = 400

/**
 * 【第 194 轮】当前行缩放（1.0~1.5）的时长：大歌词横/竖屏与小歌词统一。
 * 旧值分别为 400 / 120~300 / 200：横屏 120ms + easeOut 起步太猛，观感生硬。
 * 改为 260ms + easeInOut(cubic)：两端速度连续，不拖沓。
 */
export const LINE_ZOOM_MS = 260

/**
 * 手动回位 / 小歌词跟随的缓动：easeInOutSine（起停柔）。
 * 换行滑行改用 easeInOutQuad（见上），与本曲线并存、互不影响。
 */
export const easeInOutSine = (p: number) => 0.5 - 0.5 * Math.cos(Math.PI * p)

/**
 * 自动回位动画的时长：随距离线性增长并夹在 [120, 300] 内，远距离不会拖沓。
 * 注意：**竖屏大歌词与小歌词的回位不用它**（两者必须同速，见 RETURN_TO_ACTIVE_MS）；
 * 目前只有横屏大歌词的回位/跟随在用，别拿它去改小歌词。
 */
export const getReturnDuration = (distance: number) =>
  Math.min(Math.max(Math.abs(distance) * 0.5, 120), 300)
