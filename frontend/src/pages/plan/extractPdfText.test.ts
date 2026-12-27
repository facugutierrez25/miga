import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { extractPdfText } from './extractPdfText'

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(), create: vi.fn(), destroy: vi.fn(), terminate: vi.fn(),
}))

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument: mocks.getDocument, PDFWorker: { create: mocks.create },
}))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/assets/pdf.worker.mjs' }))

const fakePdf = (content = '%PDF-1.4', size = content.length) => ({
  size, arrayBuffer: async () => new TextEncoder().encode(content).buffer,
} as File)
const page = (...lines: string[]) => ({
  streamTextContent: () => new ReadableStream({
    start(controller) {
      controller.enqueue({ items: lines.map(str => ({ str, hasEOL: true })) })
      controller.close()
    },
  }),
})
const doc = (...pages: ReturnType<typeof page>[]) => {
  mocks.getDocument.mockReturnValue({ promise: Promise.resolve({
    numPages: pages.length,
    getPage: async (index: number) => pages[index - 1],
  }) })
}
const signal = () => new AbortController().signal

beforeEach(() => {
  vi.resetAllMocks()
  mocks.create.mockReturnValue({ destroy: mocks.destroy })
  vi.stubGlobal('Worker', class { terminate = mocks.terminate })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('lectura local de PDF', () => {
  it('extrae las líneas fielmente y termina el worker, sin URL de documento', async () => {
    doc(page('Comida: Desayuno | 08:00', '1 Lácteos'), page('Comida: Cena', '2 Proteínas'))
    expect(await extractPdfText(fakePdf(), signal())).toBe('Comida: Desayuno | 08:00\n1 Lácteos\n\nComida: Cena\n2 Proteínas')
    expect(mocks.getDocument).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.any(Uint8Array), worker: expect.any(Object),
      useWorkerFetch: false, useWasm: false, useSystemFonts: false, disableFontFace: true,
    }))
    expect(mocks.getDocument.mock.calls[0][0]).not.toHaveProperty('url')
    expect(mocks.destroy).toHaveBeenCalledOnce()
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
  it('rechaza firma incorrecta, archivo vacío y más de 10 MB antes de abrir worker', async () => {
    await expect(extractPdfText(fakePdf('No PDF'), signal())).rejects.toThrow('no es un PDF válido')
    await expect(extractPdfText(fakePdf('', 0), signal())).rejects.toThrow('hasta 10 MB')
    await expect(extractPdfText(fakePdf('%PDF-', 10_000_001), signal())).rejects.toThrow('hasta 10 MB')
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('rechaza más de cinco páginas y libera el worker', async () => {
    doc(...Array.from({ length: 6 }, () => page('Texto')))
    await expect(extractPdfText(fakePdf(), signal())).rejects.toThrow('hasta 5 páginas')
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
  it('rechaza texto demasiado largo sin devolver un documento truncado', async () => {
    doc(page('a'.repeat(5001)))
    await expect(extractPdfText(fakePdf(), signal())).rejects.toThrow('5.000 caracteres')
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
  it('rechaza páginas sin texto en un PDF mixto', async () => {
    doc(page('Comida: Cena', '1 PRO'), page(' '))
    await expect(extractPdfText(fakePdf(), signal())).rejects.toThrow('sin texto seleccionable')
  })
  it('usa un mensaje genérico en PDF cifrado/dañado sin exponer el error interno', async () => {
    mocks.getDocument.mockReturnValue({ promise: Promise.reject(new Error('Contenido que no debe mostrarse')) })
    await expect(extractPdfText(fakePdf(), signal())).rejects.toThrow('No pude leer el PDF')
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
  it('cancela durante lectura y termina el worker sin esperar el resultado', async () => {
    const controller = new AbortController()
    mocks.getDocument.mockReturnValue({ promise: new Promise(() => {}) })
    const pending = extractPdfText(fakePdf(), controller.signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(mocks.getDocument).toHaveBeenCalledOnce())
    controller.abort()
    await rejected
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
  it('incluye la apertura del archivo en el timeout y no inicia un worker tardío', async () => {
    vi.useFakeTimers()
    let resolve!: (value: ArrayBuffer) => void
    const file = { size: 12, arrayBuffer: () => new Promise<ArrayBuffer>(r => { resolve = r }) } as File
    const pending = extractPdfText(file, signal())
    const rejected = expect(pending).rejects.toThrow('tardó demasiado')
    await vi.advanceTimersByTimeAsync(15_000)
    await rejected
    resolve(new TextEncoder().encode('%PDF-1.4').buffer)
    await Promise.resolve()
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('termina el worker si la lectura queda colgada', async () => {
    vi.useFakeTimers()
    mocks.getDocument.mockReturnValue({ promise: new Promise(() => {}) })
    const pending = extractPdfText(fakePdf(), signal())
    const rejected = expect(pending).rejects.toThrow('tardó demasiado')
    await vi.waitFor(() => expect(mocks.getDocument).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(15_000)
    await rejected
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
})
