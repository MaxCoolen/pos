'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  openKlantenscherm:  () => ipcRenderer.invoke('open-klantenscherm'),
  sluitKlantenscherm: () => ipcRenderer.invoke('sluit-klantenscherm'),
  detecteerSchermen:  () => ipcRenderer.invoke('detecteer-schermen'),
  minimaliseerApp:    () => ipcRenderer.invoke('minimaliseer-app'),
  zetKlantenschermAuto: (aan) => ipcRenderer.invoke('klantenscherm-auto', aan === true),
  printers:           () => ipcRenderer.invoke('printers'),
  printRaw:           (printer, data) => ipcRenderer.invoke('print-raw', printer, data),
  isElectron: true,
})
