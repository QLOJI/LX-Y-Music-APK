import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { View } from 'react-native'

import ConfirmAlert, { type ConfirmAlertType } from '@/components/common/ConfirmAlert'
import Input, { type InputType } from '@/components/common/Input'
import Text from '@/components/common/Text'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import { useI18n } from '@/lang'

interface NameInputType {
  getText: () => string
  setText: (text: string) => void
  focus: () => void
}

const NameInput = forwardRef<NameInputType, {}>((props, ref) => {
  const theme = useTheme()
  const [text, setText] = useState('')
  const inputRef = useRef<InputType>(null)

  useImperativeHandle(ref, () => ({
    getText() {
      return text.trim()
    },
    setText(value) {
      setText(value)
    },
    focus() {
      inputRef.current?.focus()
    },
  }))

  return (
    <Input
      ref={inputRef}
      value={text}
      onChangeText={setText}
      style={{ ...styles.input, backgroundColor: theme['c-primary-input-background'] }}
      clearBtn
    />
  )
})

export interface SoundEffectPresetSaveModalType {
  show: (options: { title: string, onSave: (name: string) => Promise<void> | void, defaultName?: string }) => void
}

export default forwardRef<SoundEffectPresetSaveModalType, {}>((props, ref) => {
  const alertRef = useRef<ConfirmAlertType>(null)
  const inputRef = useRef<NameInputType>(null)
  const [visible, setVisible] = useState(false)
  const [title, setTitle] = useState('')
  const saveHandlerRef = useRef<((name: string) => Promise<void> | void) | null>(null)
  const savingRef = useRef(false)
  const t = useI18n() as (key: string, val?: Record<string, string | number | boolean>) => string

  useImperativeHandle(ref, () => ({
    show({ title, onSave, defaultName = '' }) {
      setTitle(title)
      saveHandlerRef.current = onSave
      if (visible) {
        alertRef.current?.setVisible(true)
        requestAnimationFrame(() => {
          inputRef.current?.setText(defaultName)
          inputRef.current?.focus()
        })
      } else {
        setVisible(true)
        requestAnimationFrame(() => {
          alertRef.current?.setVisible(true)
          requestAnimationFrame(() => {
            inputRef.current?.setText(defaultName)
            inputRef.current?.focus()
          })
        })
      }
    },
  }))

  const handleConfirm = async() => {
    if (savingRef.current) return
    const name = (inputRef.current?.getText() ?? '').slice(0, 20)
    if (!name) {
      toast(t('input_error'))
      return
    }
    savingRef.current = true
    try {
      await saveHandlerRef.current?.(name)
      inputRef.current?.setText('')
    } catch (err) {
      console.warn('save sound effect preset failed:', err)
    } finally {
      savingRef.current = false
      // 【第 278 轮】无论保存成败都收掉弹窗（失败也不把用户困在弹窗里）；保存成功时
      // onSave 已把新列表写回 SoundEffectControl 的 state，下方预设行当拍显示新预设
      alertRef.current?.setVisible(false)
    }
  }

  return visible ? (
    <ConfirmAlert
      ref={alertRef}
      title={title}
      onConfirm={() => { void handleConfirm() }}
      onCancel={() => {
        inputRef.current?.setText('')
      }}>
      <View style={styles.content}>
        <Text style={styles.label}>{t('setting_play_sound_effect_preset_name')}</Text>
        <NameInput ref={inputRef} />
      </View>
    </ConfirmAlert>
  ) : null
})

const styles = createStyle({
  content: {
    // 【第 288 轮】不用 gap：安卓 ScrollView 的 native 测量不计 gap，内容被量短 → 底部输入框
    // 被裁掉一截（下面圆角消失、上下不对称）。间距改由 label 的 marginBottom 承担（margin 会
    // 进 native 测量），再留底部余量兜住安卓文字实测高度差（实测约 6dp）。
    paddingBottom: 8,
  },
  label: {
    marginBottom: 10,
  },
  input: {
    flexGrow: 1,
    // 【第 283 轮·Android】给输入框一个下限宽度：Dialog 的 minWidth:'60%' 在安卓下撑不开宽度时，
    // 弹窗会缩成内容宽（标题截断、取消/确认按钮挤成竖排）。与其它输入弹窗（歌单重命名 / 移动
    // 位置）同口径取 260，弹窗宽度随之稳定、按钮与标题单行完整显示。
    minWidth: 260,
  },
})
