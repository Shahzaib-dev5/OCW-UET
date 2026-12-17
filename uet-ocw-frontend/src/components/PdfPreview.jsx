import { useEffect, useRef, useState } from 'react'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker&url'
import DocumentReader from './DocumentReader'
import { readPdfOutline } from '../data/documentOutline'

export default function PdfPreview({ file }) {
  const viewportRef = useRef(null)
  const canvasRef = useRef(null)
  const [pdf, setPdf] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(100)
  const [entries, setEntries] = useState([])
  const [selectedEntry, setSelectedEntry] = useState(null)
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
    if (!pdf) return
    let active = true
    readPdfOutline(pdf, () => active).then((outline) => {
      if (active) setEntries(outline)
    })
    return () => { active = false }
  }, [pdf])

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const width = Math.floor(contentRect.width)
      const height = Math.floor(contentRect.height)
      setSize((current) => current.width === width && current.height === height ? current : { width, height })
    })
    observer.observe(viewportRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!pdf || !size.width || !size.height) return
    let active = true
    let renderTask

    async function renderPage() {
      try {
        const page = await pdf.getPage(pageNumber)
        if (!active) return

        const canvas = canvasRef.current
        const original = page.getViewport({ scale: 1 })
        const fit = Math.min(size.width / original.width, size.height / original.height)
        const viewport = page.getViewport({ scale: fit * zoom / 100 })
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8_000_000 / (viewport.width * viewport.height)))
        canvas.width = Math.max(1, Math.floor(viewport.width * pixelRatio))
        canvas.height = Math.max(1, Math.floor(viewport.height * pixelRatio))
        renderTask = page.render({
          canvas,
          viewport,
          transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
        })
        await renderTask.promise
        if (active) setRenderResult({ pageNumber, size, zoom, width: viewport.width, error: '' })
      } catch {
        if (active) setRenderResult({ pageNumber, size, zoom, error: 'Unable to display this page. You can still download the PDF.' })
      }
    }

    renderPage()
    return () => {
      active = false
      renderTask?.cancel()
    }
  }, [pdf, pageNumber, size, zoom])

  function goToPage(page, entry = null) {
    setPageNumber(page)
    setSelectedEntry(entry)
    viewportRef.current.scrollTo(0, 0)
  }

  const currentRender = renderResult?.pageNumber === pageNumber && renderResult.size === size && renderResult.zoom === zoom
    ? renderResult : null
  const error = loadError || currentRender?.error
  const activeEntry = selectedEntry ?? entries.reduce((best, entry, index) => (
    entry.page <= pageNumber && (best === -1 || entry.page > entries[best].page) ? index : best
  ), -1)

  return (
    <DocumentReader
      label="PDF preview"
      entries={entries}
      activeEntry={activeEntry}
      onNavigate={(index) => goToPage(entries[index].page, index)}
      contentsStatus={loadError ? 'Contents unavailable.' : 'Finding chapters…'}
      viewportRef={viewportRef}
      controls={pdf && (
        <>
          <button type="button" disabled={pageNumber === 1} onClick={() => goToPage(pageNumber - 1)}>Previous</button>
          <span aria-live="polite">Page {pageNumber} of {pdf.numPages}</span>
          <button type="button" disabled={pageNumber === pdf.numPages} onClick={() => goToPage(pageNumber + 1)}>Next</button>
          <button type="button" aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom((value) => value - 25)}>−</button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 250} onClick={() => setZoom((value) => value + 25)}>+</button>
        </>
      )}
    >
      {error && <p className="status-note error" role="alert">{error}</p>}
      {!error && !currentRender && <p className="status-note" role="status">Preparing PDF preview…</p>}
      <canvas
        ref={canvasRef}
        className="document-reader-pdf-page"
        style={{ width: currentRender?.width }}
        hidden={!currentRender || Boolean(error)}
        role="img"
        aria-label={`PDF page ${pageNumber}`}
      />
    </DocumentReader>
  )
}
