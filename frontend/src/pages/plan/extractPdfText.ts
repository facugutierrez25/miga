import { MAX_IMPORT_LENGTH } from './parsePlanImport'

const MAX_PDF_BYTES = 10_000_000
const MAX_PDF_PAGES = 5
const PDF_TIMEOUT_MS = 15_000

class PdfImportError extends Error {}

export async function extractPdfText(file: File, signal: AbortSignal): Promise<string> {
  const checkCancelled = () => {
    if (signal.aborted) throw new DOMException('Cancelado', 'AbortError')
  }
  checkCancelled()
  if (!file.size || file.size > MAX_PDF_BYTES) throw new PdfImportError('Elegí un PDF de hasta 10 MB.')
  // Los bytes se transfieren a un worker local; nunca se proporciona una URL del documento a PDF.js.
  let port: Worker | undefined
  let worker: import('pdfjs-dist').PDFWorker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let cancel: (() => void) | undefined
  const stop = new Promise<never>((_, reject) => {
    cancel = () => reject(new DOMException('Cancelado', 'AbortError'))
    signal.addEventListener('abort', cancel, { once: true })
    timer = setTimeout(() => reject(new PdfImportError('El PDF tardó demasiado. Probá pegando el texto.')), PDF_TIMEOUT_MS)
  })
  try {
    const read = async () => {
      let data: Uint8Array
      try {
        data = new Uint8Array(await file.arrayBuffer())
      } catch {
        throw new PdfImportError('No pude abrir el archivo. Probá elegirlo de nuevo o pegá el texto.')
      }
      checkCancelled()
      if (stopped) throw new DOMException('Cancelado', 'AbortError')
      if (String.fromCharCode(...data.subarray(0, 5)) !== '%PDF-') {
        throw new PdfImportError('El archivo no es un PDF válido.')
      }
      const [{ getDocument, PDFWorker }, { default: workerUrl }] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ])
      checkCancelled()
      if (stopped) throw new DOMException('Cancelado', 'AbortError')
      // Sin CDN, contexto de renderizado o fallback a worker simulado en el hilo de UI.
      port = new Worker(workerUrl, { type: 'module' })
      worker = PDFWorker.create({ port, verbosity: 0 })
      const task = getDocument({
        data, worker, verbosity: 0, stopAtErrors: true,
        useWorkerFetch: false, useWasm: false, useSystemFonts: false,
        disableFontFace: true, isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false, enableXfa: false,
        disableRange: true, disableStream: true, disableAutoFetch: true,
      })
      const pdf = await task.promise
      if (pdf.numPages > MAX_PDF_PAGES) throw new PdfImportError('El PDF puede tener hasta 5 páginas.')
      let text = ''
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        checkCancelled()
        const page = await pdf.getPage(pageNumber)
        const reader = page.streamTextContent().getReader()
        let pageText = ''
        try {
          while (true) {
            checkCancelled()
            const { value, done } = await reader.read()
            if (done) break
            for (const item of value.items) {
              if (!('str' in item)) continue
              pageText += item.str + (item.hasEOL ? '\n' : '')
              if (text.length + pageText.length > MAX_IMPORT_LENGTH) {
                throw new PdfImportError('El PDF supera los 5.000 caracteres. Pegá solo las indicaciones de tu plan.')
              }
            }
          }
        } finally {
          reader.releaseLock()
        }
        if (!pageText.trim()) throw new PdfImportError('Hay páginas sin texto seleccionable. Pegá las indicaciones o cargá tu plan a mano.')
        text += (text ? '\n\n' : '') + pageText.trim()
        if (text.length > MAX_IMPORT_LENGTH) throw new PdfImportError('El PDF supera los 5.000 caracteres. Pegá solo las indicaciones de tu plan.')
      }
      if (!text.trim()) throw new PdfImportError('No encontré texto seleccionable. Pegá las indicaciones o cargá tu plan a mano.')
      return text
    }
    return await Promise.race([read(), stop])
  } catch (error) {
    if (signal.aborted || error instanceof PdfImportError) throw error
    // No mostramos ni registramos los errores internos, que pueden incluir contenido del documento.
    throw new PdfImportError('No pude leer el PDF. Si está protegido, escaneado o dañado, pegá el texto o cargá tu plan a mano.')
  } finally {
    stopped = true
    clearTimeout(timer)
    if (cancel) signal.removeEventListener('abort', cancel)
    // El worker dedicado se termina también ante cancelación, timeout o archivo inválido.
    try { worker?.destroy() } finally { port?.terminate() }
  }
}
