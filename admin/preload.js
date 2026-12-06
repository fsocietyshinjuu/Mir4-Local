const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('admin', {
  init: () => ipcRenderer.invoke('admin:init'),
  saveDraft: (draft) => ipcRenderer.invoke('draft:save', draft),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  pull: () => ipcRenderer.invoke('github:pull'),
  previewPublish: (data) => ipcRenderer.invoke('github:preview', data),
  publish: (data) => ipcRenderer.invoke('github:publish', data),
  backups: () => ipcRenderer.invoke('github:backups'),
  rollback: (index) => ipcRenderer.invoke('github:rollback', index),
  uploadBadge: (payload) => ipcRenderer.invoke('asset:uploadBadge', payload),
  deleteBadge: (payload) => ipcRenderer.invoke('asset:deleteBadge', payload),
  translate: (texts, lang) => ipcRenderer.invoke('translate:text', { texts, lang }),
  forumStats: () => ipcRenderer.invoke('admin:forumStats'),
});
