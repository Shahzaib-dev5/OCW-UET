import { useEffect, useRef, useState } from 'react'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker&url'

export default function PdfPreview({ file }) {
  const viewportRef = useRef(null)
  const canvasRef = useRef(null)
  const [pdf, setPdf] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [width, setWidth] = useState(0)
  const [renderResult, setRenderResult] = useState(null)

  useEffect(() => {
    let active = true
    let loadingTask

    async function openPdf() {
      try {
        const { getDocument, GlobalWorkerOptions, version } = await import('pdfjs-dist/legacy/build/pdf.mjs')
        const data = await file.arrayBuffer()
        if (!active) return

        GlobalWorkerOptions.workerSrc = workerUrl
        const assetRoot = import.meta.env.DEV
          ? '/node_modules/pdfjs-dist/'
          : `${import.meta.env.BASE_URL}assets/pdfjs-${version}/`
        loadingTask = getDocument({
          data,
          cMapUrl: `${assetRoot}cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${assetRoot}standard_fonts/`,
          wasmUrl: `${assetRoot}wasm/`,
          iccUrl: `${assetRoot}iccs/`,
          enableXfa: false,
        })
        const document = await loadingTask.promise
        if (active) setPdf(document)
      } catch (error) {
        if (!active) return
        setLoadError(error.name === 'PasswordException'
          ? 'This PDF is password-protected. Download it to enter its password.'
          : 'Unable to open this PDF. You can still download the file.')
      }
    }

    openPdf()
    return () => {
      active = false
      loadingTask?.destroy().catch(() => {})
    }
  }, [file])

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width))
    })
    observer.observe(viewportRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!pdf || !width) return
    let active = true
    let renderTask

    async function renderPage() {
      try {
        const page = await pdf.getPage(pageNumber)
        if (!active) return

        const canvas = canvasRef.current
        const original = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: width / original.width })
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8_000_000 / (viewport.width * viewport.height)))
        canvas.width = Math.max(1, Math.floor(viewport.width * pixelRatio))
        canvas.height = Math.max(1, Math.floor(viewport.height * pixelRatio))
        renderTask = page.render({
          canvas,
          viewport,
          transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
        })
        await renderTask.promise
        if (active) setRenderResult({ pageNumber, width, error: '' })
      } catch {
        if (active) setRenderResult({ pageNumber, width, error: 'Unable to display this page. You can still download the PDF.' })
      }
    }

    renderPage()
    return () => {
      active = false
      renderTask?.cancel()
    }
  }, [pdf, pageNumber, width])

  const currentRender = renderResult?.pageNumber === pageNumber && renderResult.width === width ? renderResult : null
  const error = loadError || currentRender?.error

  return (
    <section className="pdf-preview" aria-label="PDF preview">
      {pdf && pdf.numPages > 1 && (
        <nav className="pdf-preview-controls" aria-label="PDF pages">
          <button type="button" className="secondary-action-button" disabled={pageNumber === 1} onClick={() => setPageNumber((page) => Math.max(1, page - 1))}>Previous</button>
          <span aria-live="polite">Page {pageNumber} of {pdf.numPages}</span>
          <button type="button" className="secondary-action-button" disabled={pageNumber === pdf.numPages} onClick={() => setPageNumber((page) => Math.min(pdf.numPages, page + 1))}>Next</button>
        </nav>
      )}
      <div ref={viewportRef}>
        {error && <p className="status-note error" role="alert">{error}</p>}
        {!error && !currentRender && <p className="status-note" role="status">Preparing PDF preview…</p>}
        <canvas ref={canvasRef} hidden={!currentRender || Boolean(error)} role="img" aria-label={`PDF page ${pageNumber}`} />
      </div>
    </section>
  )
}
