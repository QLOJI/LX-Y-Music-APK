import { type NativeScrollEvent, type FlatList, type NativeSyntheticEvent } from 'react-native'

const easeInOutQuad = (t: number, b: number, c: number, d: number): number => {
  t /= d / 2
  if (t < 1) return (c / 2) * t * t + b
  t--
  return (-c / 2) * (t * (t - 2) - 1) + b
}

type Noop = () => void
const noop: Noop = () => {}

type ScrollElement<T> = {
  lx_scrollLockKey?: number
  lx_scrollNextParams?: [
    ScrollElement<FlatList<any>>,
    NativeSyntheticEvent<NativeScrollEvent>['nativeEvent'],
    number,
    number,
    Noop,
  ]
  lx_scrollTimeout?: NodeJS.Timeout
  lx_scrollDelayTimeout?: NodeJS.Timeout
} & T

const handleScrollY = (
  element: ScrollElement<FlatList<any>>,
  info: NativeSyntheticEvent<NativeScrollEvent>['nativeEvent'],
  to: number,
  duration = 300,
  fn = noop,
): Noop => {
  if (element == null) {
    fn()
    return noop
  }

  const clean = () => {
    element.lx_scrollLockKey = undefined
    element.lx_scrollNextParams = undefined
    if (element.lx_scrollTimeout) clearTimeout(element.lx_scrollTimeout)
    element.lx_scrollTimeout = undefined
  }
  if (element.lx_scrollLockKey) {
    element.lx_scrollNextParams = [element, info, to, duration, fn]
    element.lx_scrollLockKey = -1
    return clean
  }

  let start = info.contentOffset.y
  if (to > start) {
    let maxScrollTop = info.contentSize.height - info.layoutMeasurement.height
    if (to > maxScrollTop) to = maxScrollTop
  } else if (to < start) {
    if (to < 0) to = 0
  } else {
    fn()
    return noop
  }
  let change = to - start
  // 步进间隔对齐 REF 参考工程（REF src/utils/scroll.ts:50 increment = 10）：
  // 由 5ms 改为 10ms，定时器回调次数减半（每段动画少一半的 JS 线程唤醒与
  // scrollToOffset 桥调用），单步位移略大；easeInOutQuad 步进本身是逐点重算的
  // 离散采样，10ms 步长在 300~600ms 动画下仍是约 30~60 个采样点，观感连续。
  const increment = 10
  if (!change) {
    fn()
    return noop
  }

  let currentTime = 0
  let val: number
  let key = Math.random()

  const animateScroll = () => {
    element.lx_scrollTimeout = undefined
    currentTime += increment
    val = Math.trunc(easeInOutQuad(currentTime, start, change, duration))
    element.scrollToOffset({ offset: val, animated: false })
    if (currentTime < duration) {
      element.lx_scrollTimeout = setTimeout(animateScroll, increment)
    } else {
      if (element.lx_scrollNextParams) {
        const [_element, info, _to, duration, fn] = element.lx_scrollNextParams
        if (to > _to && info.contentOffset.y < val) info.contentOffset.y = val
        info.contentOffset.y = val
        clean()
        handleScrollY(_element, info, _to, duration, fn)
      } else {
        clean()
        fn()
      }
    }
  }

  element.lx_scrollLockKey = key
  animateScroll()

  return clean
}
/**
 * 设置滚动条位置
 * @param element 要设置滚动的容器 dom
 * @param to 滚动的目标位置
 * @param duration 滚动完成时间 ms
 * @param fn 滚动完成后的回调
 * @param delay 延迟执行时间
 */
/**
 * rAF 版定时长滚动：与 scrollTo 的边界/回调口径一致，区别是逐帧按**浮点**偏移写入，
 * 不跟 10ms 定时器错拍（120Hz 下尤其明显），用于歌词回位这类必须丝滑的路径。
 * 取消函数被调用时不触发完成回调。
 */
export const scrollToRaf = (
  element: ScrollElement<FlatList<any>> | null,
  info: NativeSyntheticEvent<NativeScrollEvent>['nativeEvent'],
  to: number,
  duration = 300,
  fn = noop,
  ease: (p: number) => number = (p: number) => p,
): Noop => {
  if (element == null) {
    fn()
    return noop
  }
  const start = info.contentOffset.y
  const maxScrollTop = info.contentSize.height - info.layoutMeasurement.height
  if (to > start) {
    if (to > maxScrollTop) to = Math.max(maxScrollTop, 0)
  } else if (to < start) {
    if (to < 0) to = 0
  }
  const change = to - start
  if (!change) {
    fn()
    return noop
  }

  const total = Math.max(duration, 1)
  let rafId = 0
  let startTs = 0
  let done = false
  const step = (ts: number) => {
    if (!startTs) startTs = ts
    const p = Math.min(1, (ts - startTs) / total)
    if (p >= 1) {
      rafId = 0
      done = true
      element.scrollToOffset({ offset: to, animated: false })
      fn()
      return
    }
    element.scrollToOffset({ offset: start + change * ease(p), animated: false })
    rafId = requestAnimationFrame(step)
  }
  rafId = requestAnimationFrame(step)

  return () => {
    if (done) return
    done = true
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }
}

/**
 * 不依赖 onScroll 快照的 rAF 逐帧滚动：从 from 直接缓动到 to。
 * 供「进入歌词页上升动画」这类首帧还没有 scroll info、且需要精确控制起点/曲线
 * （offset 从 0 起）的场景使用。终点由调用方保证在可滚范围内。
 */
export const scrollOffsetRaf = (
  element: ScrollElement<FlatList<any>> | null,
  from: number,
  to: number,
  duration = 300,
  fn = noop,
  ease: (p: number) => number = (p: number) => p,
): Noop => {
  if (element == null) {
    fn()
    return noop
  }
  const change = to - from
  if (!change) {
    element.scrollToOffset({ offset: to, animated: false })
    fn()
    return noop
  }
  const total = Math.max(duration, 1)
  let rafId = 0
  let startTs = 0
  let done = false
  const step = (ts: number) => {
    if (!startTs) startTs = ts
    const p = Math.min(1, (ts - startTs) / total)
    if (p >= 1) {
      rafId = 0
      done = true
      element.scrollToOffset({ offset: to, animated: false })
      fn()
      return
    }
    element.scrollToOffset({ offset: from + change * ease(p), animated: false })
    rafId = requestAnimationFrame(step)
  }
  rafId = requestAnimationFrame(step)
  return () => {
    if (done) return
    done = true
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }
}

/**
 * 动态目标版 rAF 滚动：每帧调用 getTo() 重新取终点。
 *
 * 用于「入场上升」：行高在动画过程中被实测修正、当前播放行也可能在这一拍推进，
 * 终点必须每帧跟着变（否则会停在旧目标上，暂停时又没人纠偏 → 高亮行不居中）。
 * 结束时精确落在最后一次 getTo() 的值上，并把该值回调出去。
 */
export const scrollOffsetRafDynamic = (
  element: ScrollElement<FlatList<any>> | null,
  from: number,
  getTo: () => number,
  duration = 300,
  fn: (to: number) => void = noop,
  ease: (p: number) => number = (p: number) => p,
): Noop => {
  if (element == null) {
    fn(getTo())
    return noop
  }
  const total = Math.max(duration, 1)
  let rafId = 0
  let startTs = 0
  let done = false
  const step = (ts: number) => {
    if (!startTs) startTs = ts
    const p = Math.min(1, (ts - startTs) / total)
    const to = getTo()
    if (p >= 1) {
      rafId = 0
      done = true
      element.scrollToOffset({ offset: to, animated: false })
      fn(to)
      return
    }
    element.scrollToOffset({ offset: from + (to - from) * ease(p), animated: false })
    rafId = requestAnimationFrame(step)
  }
  rafId = requestAnimationFrame(step)
  return () => {
    if (done) return
    done = true
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }
}

export const scrollTo = (
  element: ScrollElement<FlatList<any>>,
  info: NativeSyntheticEvent<NativeScrollEvent>['nativeEvent'],
  to: number,
  duration = 300,
  fn = () => {},
  delay = 0,
): (() => void) => {
  let cancelFn: () => void
  if (element.lx_scrollDelayTimeout != null) {
    clearTimeout(element.lx_scrollDelayTimeout)
    element.lx_scrollDelayTimeout = undefined
  }
  if (delay) {
    let scrollCancelFn: Noop
    cancelFn = () => {
      if (element.lx_scrollDelayTimeout == null) {
        scrollCancelFn?.()
      } else {
        clearTimeout(element.lx_scrollDelayTimeout)
        element.lx_scrollDelayTimeout = undefined
      }
    }
    element.lx_scrollDelayTimeout = setTimeout(() => {
      element.lx_scrollDelayTimeout = undefined
      scrollCancelFn = handleScrollY(element, info, to, duration, fn)
    }, delay)
  } else {
    cancelFn = handleScrollY(element, info, to, duration, fn) ?? noop
  }
  return cancelFn
}
