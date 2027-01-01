import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { appHtml, homeHtml } from './prerender-html.mjs'

const template = readFileSync('index.html', 'utf8')
const parse = html => new DOMParser().parseFromString(html, 'text/html')

describe('HTML público e interno', () => {
  it('incluye una tarjeta de Miga en la portada sin depender de JavaScript', () => {
    const doc = parse(homeHtml(template, '<h1>Seguí tu plan sin complicarte</h1>'))
    const meta = property => doc.head.querySelector(`meta[property="${property}"]`)?.content
    expect(meta('og:type')).toBe('website')
    expect(meta('og:title')).toBe('Miga · Seguí tu plan sin complicarte')
    expect(meta('og:description')).toContain('Con o sin nutricionista.')
    expect(meta('og:url')).toBe('https://miga.uy/')
    expect(meta('og:image')).toBe('https://miga.uy/miga-compartir-v1.png')
    expect(meta('og:image:type')).toBe('image/png')
    expect(meta('og:image:width')).toBe('1200')
    expect(meta('og:image:height')).toBe('630')
    expect(meta('og:image:alt')).toContain('Miga')
    expect(doc.head.querySelector('meta[name="twitter:card"]')?.content).toBe('summary_large_image')
    expect(doc.head.querySelector('meta[name="twitter:image"]')?.content).toBe(meta('og:image'))
    expect(doc.head.querySelector('link[rel="canonical"]')?.href).toBe(meta('og:url'))
    expect(doc.head.querySelector('meta[name="description"]')).not.toBeNull()
    expect(doc.head.querySelector('meta[name="robots"]')).toBeNull()
    expect(doc.querySelector('#root h1')?.textContent).toBe('Seguí tu plan sin complicarte')
    expect(doc.head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1)
  })

  it('mantiene las rutas internas sin tarjeta social, contenido de portada ni indexación', () => {
    const doc = parse(appHtml(template))
    expect(doc.head.querySelector('meta[name="robots"]')?.content).toBe('noindex')
    expect(doc.head.querySelector('meta[property^="og:"]')).toBeNull()
    expect(doc.head.querySelector('meta[name^="twitter:"]')).toBeNull()
    expect(doc.head.querySelector('meta[name="description"]')).toBeNull()
    expect(doc.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(doc.querySelector('#root')?.innerHTML).toBe('')
  })

  it('la imagen declarada es un PNG versionado con las dimensiones correctas', () => {
    const image = readFileSync('public/miga-compartir-v1.png')
    expect(image.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect(image.toString('ascii', 12, 16)).toBe('IHDR')
    expect(image.readUInt32BE(16)).toBe(1200)
    expect(image.readUInt32BE(20)).toBe(630)
    expect(image.length).toBeLessThan(500_000)
  })
})
