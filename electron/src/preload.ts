import { contextBridge, ipcRenderer } from 'electron'
import type { Pattern, Settings } from './pattern'
import type { Progress } from './protocol'
const bridge = {
  ports: (): Promise<string[]> => ipcRenderer.invoke('ports'),
  start: (path: string, p: Pattern, s: Settings): Promise<void> =>
    ipcRenderer.invoke('start', path, p, s),
  stop: (): Promise<void> => ipcRenderer.invoke('stop'),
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
