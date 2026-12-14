import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Pattern, Settings } from './pattern'
import type { Progress } from './protocol'
const bridge = {
  usb: (): Promise<{ path: string; label: string; uno: boolean }[]> => ipcRenderer.invoke('usb'),
  start: (path: string, p: Pattern, s: Settings, testing = false): Promise<void> =>
    ipcRenderer.invoke('start', path, p, s, testing),
  command: (code: number, ...args: number[]) => ipcRenderer.invoke('command', code, ...args),
  discover: (): Promise<string[]> => ipcRenderer.invoke('discover'),
  language: (locale: string): Promise<Record<string, string>> =>
    ipcRenderer.invoke('language', locale),
  catalog: (): Promise<{ names: string[]; locales: string[] }> => ipcRenderer.invoke('catalog'),
  history: (): Promise<string[]> => ipcRenderer.invoke('history'),
  initial: (): Promise<string> => ipcRenderer.invoke('initial'),
  image: (path: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; name: string }> =>
    ipcRenderer.invoke('image', path),
  path: (file: File) => webUtils.getPathForFile(file),
  remember: (path: string) => ipcRenderer.invoke('remember', path),
  check: (): Promise<{
    latest?: string
    version: string
    newer: boolean
    firmware: string
    available: boolean
  }> => ipcRenderer.invoke('check'),
  download: () => ipcRenderer.invoke('download'),
  flash: (port: string, choice: string): Promise<boolean> =>
    ipcRenderer.invoke('flash', port, choice),
  feedback: (
    title: string,
    body: string,
    action: 'copy' | 'github',
  ): Promise<{ created: boolean; message: string }> =>
    ipcRenderer.invoke('feedback', title, body, action),
  stop: (): Promise<void> => ipcRenderer.invoke('stop'),
  userGuide: (topic: string, locale: string): Promise<void> =>
    ipcRenderer.invoke('user-guide', topic, locale),
  visit: (section: string) => ipcRenderer.invoke('visit', section),
  progress: (fn: (p: Progress) => void) => {
    ipcRenderer.on('progress', (_, p) => fn(p))
  },
  failure: (fn: (s: string) => void) => {
    ipcRenderer.on('failure', (_, s) => fn(s))
  },
}
contextBridge.exposeInMainWorld('ayab', bridge)
declare global {
  interface Window {
    ayab: typeof bridge
  }
}
