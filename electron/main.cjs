'use strict'

const { app, BrowserWindow, ipcMain, screen, session, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const url = require('url')
const { execFile } = require('child_process')

// Voorkom crashes bij Supabase realtime websockets
app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors')

const isDev = !app.isPackaged
const DIST_MAP = path.resolve(__dirname, '../dist')

// ─── Toegestane origins voor navigatie ────────────────────────────────────────

/**
 * Alleen de eigen app is "intern": in productie uitsluitend bestanden in de
 * meegeleverde dist-map (dus niet willekeurige bestanden op de schijf), in
 * ontwikkeling alleen de Vite-server.
 */
function isInternalUrl(adres) {
  try {
    const parsed = new URL(adres)
    if (isDev) {
      return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    }
    if (parsed.protocol !== 'file:') return false
    const bestand = path.resolve(url.fileURLToPath(parsed))
    return bestand === DIST_MAP || bestand.startsWith(DIST_MAP + path.sep)
  } catch {
    return false
  }
}

/** Externe links die we in de gewone browser mogen openen (Mollie-testpagina). */
function magExternOpenen(adres) {
  try {
    const parsed = new URL(adres)
    return parsed.protocol === 'https:' && (parsed.hostname === 'mollie.com' || parsed.hostname.endsWith('.mollie.com'))
  } catch {
    return false
  }
}

/** Gedeelde, dichtgezette instellingen voor elk venster. */
const VEILIGE_WEBPREFERENCES = {
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  // Ontwikkelaarstools alleen tijdens ontwikkeling: anders kan iemand achter de
  // kassa de inlogsessie uitlezen
  devTools: isDev,
}

// ─── Elk venster en elke pagina: dicht tenzij expliciet toegestaan ───────────
app.on('web-contents-created', (_e, contents) => {
  // Nieuwe vensters: alleen een leeg venster voor de PDF-export (eigen inhoud),
  // Mollie-links in de gewone browser, al het andere geweigerd
  contents.setWindowOpenHandler(({ url: adres }) => {
    if (adres === 'about:blank' || adres === '') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { ...VEILIGE_WEBPREFERENCES, preload: undefined } },
      }
    }
    if (magExternOpenen(adres)) void shell.openExternal(adres)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, adres) => {
    if (!isInternalUrl(adres)) {
      console.warn('[Electron] Geblokkeerde navigatie:', adres)
      event.preventDefault()
    }
  })
  contents.on('will-redirect', (event, adres) => {
    if (!isInternalUrl(adres)) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
})

// ─── IPC: alleen berichten van de eigen app-vensters ────────────────────────
function vanEigenVenster(event, alleenKassa = false) {
  const frame = event.senderFrame
  if (!frame || frame.parent !== null || !isInternalUrl(frame.url)) return false
  const kassa = mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents
  if (alleenKassa) return Boolean(kassa)
  const klant = klantenschermWindow && !klantenschermWindow.isDestroyed() && event.sender === klantenschermWindow.webContents
  return Boolean(kassa || klant)
}

// Maar één kassa-venster tegelijk: een tweede start focust het bestaande venster
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

let mainWindow = null
let klantenschermWindow = null

// ─── Hoofdvenster (POS) ──────────────────────────────────────────────────────

function createMainWindow() {
  mainWindow = new BrowserWindow({
    fullscreen: true,
    autoHideMenuBar: true,
    webPreferences: VEILIGE_WEBPREFERENCES,
  })

  // Zelfherstel: crasht of bevriest de pagina, dan herladen we hem automatisch.
  // Winkelwagen en onverstuurde verkopen staan in localStorage en blijven bewaard.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[Electron] Renderer weg:', details.reason)
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => mainWindow && !mainWindow.isDestroyed() && mainWindow.reload(), 1000)
    }
  })
  let vastTimer = null
  mainWindow.on('unresponsive', () => {
    console.error('[Electron] Venster reageert niet; herladen over 15 s als dat zo blijft')
    clearTimeout(vastTimer)
    vastTimer = setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.forcefullyCrashRenderer()
    }, 15000)
  })
  mainWindow.on('responsive', () => { clearTimeout(vastTimer); vastTimer = null })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // App volledig afsluiten als het hoofdvenster gesloten wordt
  mainWindow.on('closed', () => {
    mainWindow = null
    app.quit()
  })
}

// ─── Klantenscherm ───────────────────────────────────────────────────────────

function openKlantenscherm() {
  if (klantenschermWindow && !klantenschermWindow.isDestroyed()) {
    klantenschermWindow.focus()
    return
  }

  // Zoek het 2e scherm; valt terug op het primaire scherm als er maar 1 is
  const displays = screen.getAllDisplays()
  const primair = screen.getPrimaryDisplay()
  const doelScherm = displays.find((d) => d.id !== primair.id) ?? primair

  klantenschermWindow = new BrowserWindow({
    x: doelScherm.bounds.x,
    y: doelScherm.bounds.y,
    fullscreen: true,
    autoHideMenuBar: true,
    webPreferences: VEILIGE_WEBPREFERENCES,
  })

  if (isDev) {
    klantenschermWindow.loadURL('http://localhost:5173/customer-display')
  } else {
    // Hash-gebaseerde routing voor file:// protocol
    klantenschermWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: 'klantenscherm',
    })
  }

  klantenschermWindow.on('closed', () => {
    klantenschermWindow = null
  })
}

// ─── IPC handlers ─────────────────────────────────────────────────────────────

ipcMain.handle('open-klantenscherm', (e) => {
  if (!vanEigenVenster(e, true)) return { success: false }
  openKlantenscherm()
  return { success: true }
})

ipcMain.handle('sluit-klantenscherm', (e) => {
  if (!vanEigenVenster(e, true)) return { success: false }
  if (klantenschermWindow && !klantenschermWindow.isDestroyed()) {
    klantenschermWindow.close()
    klantenschermWindow = null
  }
  return { success: true }
})

ipcMain.handle('detecteer-schermen', (e) => {
  if (!vanEigenVenster(e)) return 0
  return screen.getAllDisplays().length
})

ipcMain.handle('minimaliseer-app', (e) => {
  if (!vanEigenVenster(e, true)) return { success: false }
  if (mainWindow) mainWindow.minimize()
  return { success: true }
})

// ─── Klantenscherm volgt het tweede scherm ────────────────────────────────────
// Scherm aangesloten → klantenscherm openen (als de kassa dat wil).
// Scherm losgekoppeld → klantenscherm sluiten, anders schuift Windows het
// venster over de kassa heen.

let klantenschermAuto = false

ipcMain.handle('klantenscherm-auto', (e, aan) => {
  if (!vanEigenVenster(e, true)) return { success: false }
  klantenschermAuto = aan === true
  return { success: true }
})

function volgSchermen() {
  screen.on('display-added', () => {
    if (!klantenschermAuto) return
    // Windows heeft even nodig om het nieuwe scherm in te richten
    setTimeout(() => {
      if (screen.getAllDisplays().length >= 2) openKlantenscherm()
    }, 1500)
  })
  screen.on('display-removed', () => {
    if (screen.getAllDisplays().length < 2 && klantenschermWindow && !klantenschermWindow.isDestroyed()) {
      klantenschermWindow.close()
      klantenschermWindow = null
    }
  })
}

// ─── Bonprinter (ESC/POS via de Windows-printerwachtrij) ─────────────────────
//
// De renderer bouwt de ESC/POS-bytes; hier gaan ze ongewijzigd (RAW) naar de
// printer via winspool. Geen native modules nodig: een klein C#-hulpje wordt
// één keer gecompileerd naar een DLL in de app-map en daarna hergebruikt.
// Printopdrachten gaan één voor één (wachtrij), zodat lade en bonnen niet door
// elkaar lopen.

const RAWPRINT_CS = `
using System;
using System.Runtime.InteropServices;
public class PosRawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string naam, out IntPtr h, IntPtr pd);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr h, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] buf, int n, out int geschreven);

  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Printer niet gevonden: " + printer);
    try {
      DOCINFO di = new DOCINFO();
      di.pDocName = "Kassa";
      di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("Printer weigert de opdracht (" + Marshal.GetLastWin32Error() + ")");
      try {
        StartPagePrinter(h);
        int geschreven;
        if (!WritePrinter(h, data, data.Length, out geschreven) || geschreven != data.Length)
          throw new Exception("Versturen naar printer mislukt (" + Marshal.GetLastWin32Error() + ")");
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
`

const RAWPRINT_PS = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  if (-not (Test-Path $env:POS_DLL)) {
    Add-Type -TypeDefinition ([IO.File]::ReadAllText($env:POS_CS)) -OutputAssembly $env:POS_DLL -OutputType Library
  }
  if (-not ('PosRawPrint' -as [type])) { Add-Type -Path $env:POS_DLL }
  [PosRawPrint]::Send($env:POS_PRINTER, [IO.File]::ReadAllBytes($env:POS_FILE))
} catch {
  [Console]::Error.WriteLine($_.Exception.GetBaseException().Message)
  exit 1
}
`

let printWachtrij = Promise.resolve()

function printRaw(printer, bytes) {
  const map = app.getPath('userData')
  const csPad = path.join(map, 'pos-rawprint-v1.cs')
  const dllPad = path.join(map, 'pos-rawprint-v1.dll')
  if (!fs.existsSync(csPad)) fs.writeFileSync(csPad, RAWPRINT_CS, 'utf8')

  const bestand = path.join(os.tmpdir(), `pos-bon-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`)
  fs.writeFileSync(bestand, bytes)

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
        Buffer.from(RAWPRINT_PS, 'utf16le').toString('base64')],
      {
        // Printernaam en paden via omgevingsvariabelen: nooit in de opdrachtregel geplakt
        env: { ...process.env, POS_PRINTER: printer, POS_FILE: bestand, POS_DLL: dllPad, POS_CS: csPad },
        timeout: 20000,
        windowsHide: true,
      },
      (err, _stdout, stderr) => {
        fs.unlink(bestand, () => {})
        if (err) {
          // PowerShell kan voortgangs-XML (CLIXML) meesturen: alleen de leesbare regel bewaren
          const tekst = String(stderr || '')
            .replace(/#< CLIXML/g, '')
            .replace(/<Objs[\s\S]*?<\/Objs>/g, '')
            .trim()
          const fout = err.killed ? 'Printer reageert niet (time-out)' : tekst || err.message || 'Onbekende printerfout'
          resolve({ ok: false, fout })
        }
        else resolve({ ok: true })
      },
    )
  })
}

ipcMain.handle('printers', async (e) => {
  if (!mainWindow || !vanEigenVenster(e, true)) return []
  const lijst = await mainWindow.webContents.getPrintersAsync()
  return lijst.map((p) => ({ naam: p.name, label: p.displayName || p.name, standaard: Boolean(p.isDefault) }))
})

ipcMain.handle('print-raw', async (e, printer, data) => {
  if (!vanEigenVenster(e, true)) return { ok: false, fout: 'Niet toegestaan' }
  if (process.platform !== 'win32') return { ok: false, fout: 'Printen werkt alleen op Windows' }
  if (typeof printer !== 'string' || printer.length === 0 || printer.length > 256) return { ok: false, fout: 'Geen printer gekozen' }
  if (!(data instanceof Uint8Array) || data.length === 0 || data.length > 2_000_000) return { ok: false, fout: 'Ongeldige printopdracht' }
  const bytes = Buffer.from(data)
  const taak = printWachtrij.then(() => printRaw(printer, bytes))
  printWachtrij = taak.catch(() => {})
  try {
    return await taak
  } catch (e) {
    return { ok: false, fout: String((e && e.message) || e) }
  }
})

// ─── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // ── Toestemmingen (camera, microfoon, locatie, meldingen, …): de kassa
  // heeft er geen nodig, dus alles geweigerd behalve schermvullend afspelen
  const toegestaan = new Set(['fullscreen'])
  session.defaultSession.setPermissionRequestHandler((_wc, recht, callback) => callback(toegestaan.has(recht)))
  session.defaultSession.setPermissionCheckHandler((_wc, recht) => toegestaan.has(recht))

  // ── CSP ──────────────────────────────────────────────────────────────────
  // In productie staat een strikte CSP als <meta> in index.html (zie
  // vite.config.ts → cspMeta; response-headers gelden niet voor file://).
  // Deze ruimere header is alleen voor de Vite-dev-server (hot reload).
  if (isDev) session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",     // 'unsafe-inline' nodig voor Vite HMR in dev
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data:",
            // Eigen promotievideo's worden lokaal bewaard en als blob: afgespeeld
            "media-src 'self' blob:",
            "connect-src 'self' https://*.supabase.co wss://*.supabase.co ws://localhost:*",
            // Alleen video-promoties op het klantenscherm (YouTube/Vimeo-embeds)
            "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
            "object-src 'none'",
            "base-uri 'self'",
          ].join('; '),
        ],
      },
    })
  })

  createMainWindow()
  volgSchermen()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})
