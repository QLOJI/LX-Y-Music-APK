import RNFS from 'react-native-fs'
import { NativeModules, Share } from 'react-native'
import {
  Dirs,
  FileSystem,
  AndroidScoped,
  type OpenDocumentOptions,
  type Encoding,
  type HashAlgorithm,
  getExternalStoragePaths as _getExternalStoragePaths,
} from 'react-native-file-system'

export type {
  FileType,
} from 'react-native-file-system'

// export const externalDirectoryPath = RNFS.ExternalDirectoryPath

export const extname = (name: string) => name.lastIndexOf('.') > 0 ? name.substring(name.lastIndexOf('.') + 1) : ''

export const temporaryDirectoryPath = Dirs.CacheDir
export const externalStorageDirectoryPath = Dirs.SDCardDir
export const privateStorageDirectoryPath = Dirs.DocumentDir

export const getExternalStoragePaths = async(is_removable?: boolean) => _getExternalStoragePaths(is_removable)

export const selectManagedFolder = async(isPersist: boolean = false) => AndroidScoped.openDocumentTree(isPersist)
export const selectFile = async(options: OpenDocumentOptions) => AndroidScoped.openDocument(options)
export const removeManagedFolder = async(path: string) => AndroidScoped.releasePersistableUriPermission(path)
export const getManagedFolders = async() => AndroidScoped.getPersistedUriPermissions()

export const getPersistedUriList = async() => AndroidScoped.getPersistedUriPermissions()


export const readDir = async(path: string) => FileSystem.ls(path)

export const unlink = async(path: string) => FileSystem.unlink(path)

export const mkdir = async(path: string) => FileSystem.mkdir(path)

export const stat = async(path: string) => FileSystem.stat(path)
export const hash = async(path: string, algorithm: HashAlgorithm) => FileSystem.hash(path, algorithm)

export const readFile = async(path: string, encoding?: Encoding) => FileSystem.readFile(path, encoding)


// export const copyFile = async(fromPath: string, toPath: string) => FileSystem.cp(fromPath, toPath)

export const moveFile = async(fromPath: string, toPath: string) => FileSystem.mv(fromPath, toPath)
export const gzipFile = async(fromPath: string, toPath: string) => FileSystem.gzipFile(fromPath, toPath)
export const unGzipFile = async(fromPath: string, toPath: string) => FileSystem.unGzipFile(fromPath, toPath)
export const gzipString = async(data: string, encoding?: Encoding) => FileSystem.gzipString(data, encoding)
export const unGzipString = async(data: string, encoding?: Encoding) => FileSystem.unGzipString(data, encoding)

export const existsFile = async(path: string) => FileSystem.exists(path)

export const rename = async(path: string, name: string) => FileSystem.rename(path, name)

export const writeFile = async(path: string, data: string, encoding?: Encoding) => FileSystem.writeFile(path, data, encoding)

export const appendFile = async(path: string, data: string, encoding?: Encoding) => FileSystem.appendFile(path, data, encoding)

// 下载进度回调限流间隔（毫秒）：RNFS 默认 progressInterval=0 = 每 8KB 块从原生主线程发一次
// DownloadProgress 事件，下载期间主线程 + JS 线程被灌满，界面冻结到下载结束才恢复。
// 与 fs.ios.ts 同一口径（250ms，调用方显式传入时仍可覆盖）。
const DOWNLOAD_PROGRESS_INTERVAL = 250

export const downloadFile = (url: string, path: string, options: Omit<RNFS.DownloadFileOptions, 'fromUrl' | 'toFile'> = {}) => {
  if (!options.headers) {
    options.headers = {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 10; Pixel 3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Mobile Safari/537.36',
    }
  }
  return RNFS.downloadFile({
    fromUrl: url, // URL to download file from
    toFile: path, // Local filesystem path to save the file to
    progressInterval: DOWNLOAD_PROGRESS_INTERVAL,
    ...options,
    // headers: options.headers, // An object of headers to be passed to the server
    // // background?: boolean;     // Continue the download in the background after the app terminates (iOS only)
    // // discretionary?: boolean;  // Allow the OS to control the timing and speed of the download to improve perceived performance  (iOS only)
    // // cacheable?: boolean;      // Whether the download can be stored in the shared NSURLCache (iOS only, defaults to true)
    // progressInterval: options.progressInterval,
    // progressDivider: options.progressDivider,
    // begin: (res: DownloadBeginCallbackResult) => void;
    // progress?: (res: DownloadProgressCallbackResult) => void;
    // // resumable?: () => void;    // only supported on iOS yet
    // connectionTimeout?: number // only supported on Android yet
    // readTimeout?: number       // supported on Android and iOS
    // // backgroundTimeout?: number // Maximum time (in milliseconds) to download an entire resource (iOS only, useful for timing out background downloads)
  })
}

export const stopDownload = (jobId: number) => {
  RNFS.stopDownload(jobId)
}

export const isSystemFileSelectorSupported = true
export const isManagedFolderSupported = true

/** Partial file read used by the diagnostics logger. */
export const read = async(path: string, length: number, position: number, encoding: Encoding = 'utf8') =>
  RNFS.read(path, length, position, encoding)

export const getWebDAVPrivateDirectory = () => `${privateStorageDirectoryPath}/WebDAV`

export const copyFile = async(fromPath: string, toPath: string) =>
  RNFS.copyFile(fromPath, toPath)

export const selectFolder = async(): Promise<{ path: string }> => {
  const folder = await AndroidScoped.openDocumentTree(false)
  return { path: folder?.path ?? '' }
}

// 分享用的 MIME 映射：音频优先，其余走通用二进制；未命中回落 */*（微信/QQ/蓝牙/文件管理都能出现）
const shareMimeTypeMap: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  ape: 'audio/x-ape',
  json: 'application/json',
  lxmc: 'application/octet-stream',
  js: 'text/javascript',
}

const normalizeSharePath = (path: string) => {
  return path.startsWith('file://') ? decodeURIComponent(path.replace(/^file:\/\//, '')) : decodeURIComponent(path)
}

export const shareFile = async(path: string): Promise<void> => {
  const filePath = normalizeSharePath(path)
  const ext = extname(filePath).toLowerCase()
  const mimeType = shareMimeTypeMap[ext] ?? '*/*'
  const title = typeof global.i18n?.t === 'function' ? global.i18n.t('share_file') : '分享'
  const share = (NativeModules.UtilsModule as { shareFile?: (path: string, mime: string, title: string) => Promise<boolean> } | undefined)?.shareFile
  if (typeof share === 'function') {
    await share(filePath, mimeType, title)
    return
  }
  const url = path.startsWith('file://') ? path : `file://${path}`
  await Share.share({ url, message: url })
}
