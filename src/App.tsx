import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { Image as ImageIcon, Layers, Map as MapIcon, ScanLine, Upload } from 'lucide-react'

import { FieldCard } from './FieldCard'
import { ImageView } from './ImageView'
import { ImportDialog } from './ImportDialog'
import { MapView } from './MapView'
import type { MapViewHandle } from './MapView'
import { formatObservationDate, loadDemoDataset } from './data'
import type { Dataset } from './data'
import { fieldCategory } from './fieldStyles'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; dataset: Dataset }
  | { status: 'error' }

export function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [localDataset, setLocalDataset] = useState<Dataset | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const importButton = useRef<HTMLButtonElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const focusResult = useRef(false)
  const dataset = localDataset ?? (state.status === 'ready' ? state.dataset : null)

  function closeImport() {
    setImportOpen(false)
    importButton.current?.focus({ preventScroll: true })
  }

  function replaceLocalDataset(next: Dataset | null) {
    focusResult.current = true
    setLocalDataset(next)
    setImportOpen(false)
  }

  useEffect(() => {
    if (focusResult.current) {
      focusResult.current = false
      resultHeading.current?.focus({ preventScroll: true })
    }
    if (localDataset) {
      return () => URL.revokeObjectURL(localDataset.observations[0].imageUrl)
    }
  }, [localDataset])

  useEffect(() => {
    const controller = new AbortController()

    loadDemoDataset(controller.signal)
      .then((dataset) => setState({ status: 'ready', dataset }))
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error' })
        }
      })

    return () => controller.abort()
  }, [])

  return (
    <>
      <a className="skip-link" href="#workspace">К рабочей области</a>
      <header className="topbar">
        <div className="topbar-content">
          <span className="wordmark" translate="no">
            <span className="brand-mark"><ScanLine aria-hidden="true" /></span>
            GeoScanner
          </span>
          <span className="mode-label">Демо-классификация</span>
          <div className="topbar-actions">
            {localDataset && (
              <button type="button" className="action-button" onClick={() => replaceLocalDataset(null)}>
                Открыть демо
              </button>
            )}
            <button ref={importButton} type="button" className="action-button primary-action" onClick={() => setImportOpen(true)}>
              <Upload data-icon="inline-start" aria-hidden="true" />
              Загрузить данные
            </button>
          </div>
        </div>
      </header>
      <main id="workspace" className="workspace" tabIndex={-1}>
        {!dataset && state.status === 'loading' && <p role="status">Открываем демо-набор…</p>}
        {!dataset && state.status === 'error' && (
          <p className="error" role="alert">
            Не удалось открыть демо-набор. Обновите страницу.
          </p>
        )}
        {dataset && <DatasetOverview key={dataset.id} dataset={dataset} headingRef={resultHeading} />}
      </main>
      {importOpen && (
        <ImportDialog onClose={closeImport} onImport={replaceLocalDataset} />
      )}
    </>
  )
}

const fieldCountRules = new Intl.PluralRules('ru-RU')
const fieldCountNames = { one: 'поле', few: 'поля', many: 'полей', other: 'полей' }

function DatasetOverview({
  dataset,
  headingRef,
}: {
  dataset: Dataset
  headingRef: Ref<HTMLHeadingElement>
}) {
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)
  const [view, setView] = useState<'map' | 'image'>('map')
  const [activeIndex, setActiveIndex] = useState(0)
  const [showContours, setShowContours] = useState(true)
  const mapView = useRef<MapViewHandle>(null)
  const imageTab = useRef<HTMLButtonElement>(null)
  const fieldList = useRef<HTMLUListElement>(null)
  const observation = dataset.observations[activeIndex]
  const fieldCount = dataset.fields.features.length
  const fieldCountLabel = fieldCountNames[fieldCountRules.select(fieldCount) as keyof typeof fieldCountNames]
  const selectedField = dataset.fields.features.find((field) => field.id === selectedFieldId)

  const openImageFromMarker = useCallback(() => {
    setView('image')
    imageTab.current?.focus({ preventScroll: true })
  }, [])

  function selectFromList(id: string) {
    setSelectedFieldId(id)
    if (view === 'map' && showContours) mapView.current?.focusField(id)
  }

  function clearSelection() {
    fieldList.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({
      preventScroll: true,
    })
    setSelectedFieldId(null)
  }

  useEffect(() => {
    for (const next of dataset.observations.slice(1)) {
      const image = new Image()
      image.src = next.imageUrl
    }
  }, [dataset.observations])

  return (
    <>
      <div className="workspace-heading">
        <h1 className="dataset-title" ref={headingRef} tabIndex={-1}>{dataset.title}</h1>
        <p className="source">
          {dataset.source === 'demo' ? <span translate="no">Sentinel‑2</span> : 'Локальный снимок'}
          <span aria-hidden="true"> · </span>
          {fieldCount} {fieldCountLabel}
        </p>
      </div>

      <div className="workspace-grid">
        <Tabs
          className="scene"
          value={view}
          onValueChange={(next) => {
            if (next === 'map' || next === 'image') setView(next)
          }}
        >
          <div className="scene-toolbar">
            <TabsList className="view-switch" aria-label="Режим просмотра">
              <TabsTrigger value="map">
                <MapIcon data-icon="inline-start" aria-hidden="true" />
                Карта
              </TabsTrigger>
              <TabsTrigger ref={imageTab} value="image">
                <ImageIcon data-icon="inline-start" aria-hidden="true" />
                Снимок
              </TabsTrigger>
            </TabsList>
            <label className="contour-toggle">
              <input
                type="checkbox"
                checked={showContours}
                onChange={(event) => setShowContours(event.currentTarget.checked)}
              />
              <Layers aria-hidden="true" />
              Контуры
            </label>
          </div>
          <TabsContent className="scene-view" value="map" forceMount tabIndex={-1}>
            <MapView
              ref={mapView}
              bounds={dataset.bounds}
              fields={dataset.fields}
              imageUrl={observation.imageUrl}
              source={dataset.source}
              observationCount={dataset.observations.length}
              onOpenImage={openImageFromMarker}
              results={observation.results}
              showContours={showContours}
              selectedFieldId={selectedFieldId}
              onFieldSelect={setSelectedFieldId}
            />
          </TabsContent>
          <TabsContent className="scene-view" value="image" tabIndex={-1}>
            <ImageView
              key={observation.id}
              bounds={dataset.bounds}
              fields={dataset.fields}
              observation={observation}
              showContours={showContours}
              selectedFieldId={selectedFieldId}
              onFieldSelect={setSelectedFieldId}
            />
          </TabsContent>
          <section className="timeline" aria-label="Таймлайн наблюдений">
            <h2>Дата съёмки</h2>
            {dataset.observations.length === 1 ? (
              <time className="single-date" dateTime={observation.date}>{formatObservationDate(observation.date)}</time>
            ) : (
              <>
                <ol className="timeline-dates">
                  {dataset.observations.map((item, index) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={index === activeIndex}
                        onClick={() => setActiveIndex(index)}
                      >
                        <time dateTime={item.date}>{formatObservationDate(item.date)}</time>
                      </button>
                    </li>
                  ))}
                </ol>
                <span className="visually-hidden" role="status">
                  Выбрана дата съёмки {formatObservationDate(observation.date)}
                </span>
              </>
            )}
            {dataset.source === 'demo' && (
              <a className="attribution" href={dataset.licenseUrl}>{dataset.attribution}</a>
            )}
          </section>
        </Tabs>

        <aside className="sidebar" aria-label="Набор наблюдений">
          <section className="panel">
            <h2 className="panel-header">Поля</h2>
            <ul className="rows field-list" ref={fieldList}>
              {dataset.fields.features.map((field) => {
                const category = fieldCategory(observation.results[field.id])
                return (
                  <li key={field.id}>
                    <button
                      className="field-button"
                      type="button"
                      aria-pressed={selectedFieldId === field.id}
                      onClick={() => selectFromList(field.id)}
                    >
                      <span className="field-details">
                        <span className="field-name">{field.properties.name}</span>
                        <span className="field-label crop-label">
                          <span className="crop-swatch" style={{ backgroundColor: category.color }} aria-hidden="true" />
                          {category.label}
                        </span>
                      </span>
                      <span className="field-id" translate="no">{field.id}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
          <FieldCard
            field={selectedField}
            observations={dataset.observations}
            activeIndex={activeIndex}
            onDateSelect={setActiveIndex}
            onClose={clearSelection}
          />
        </aside>
      </div>
    </>
  )
}
