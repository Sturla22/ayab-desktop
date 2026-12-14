import { activeProject, type Work } from './garment'
import type { Position } from './project'

// Keep pass updates small. A new design and its starting position commit together.
// The separately pinned machine job survives opening another image or rehearsing.
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('ayab-projects', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('work')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export async function storeWork(values: Record<string, unknown>) {
  const db = await database
  const transaction = db.transaction('work', 'readwrite', { durability: 'strict' })
  const store = transaction.objectStore('work')
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) store.delete(key)
    else store.put(value, key)
  }
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    // Submit queued writes before a quick reload can discard the transaction.
    transaction.commit()
  })
}

export async function readWork<T>(key: string): Promise<T | undefined> {
  const db = await database
  return new Promise((resolve, reject) => {
    const request = db.transaction('work').objectStore('work').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function readProject(key: 'draft' | 'machine') {
  const [project, position] = await Promise.all([
    readWork<Work>(key),
    readWork<Position>(key + 'Position'),
  ])
  if (project && position) activeProject(project).position = position
  return project
}
