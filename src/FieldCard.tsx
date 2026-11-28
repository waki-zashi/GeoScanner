import { Map as MapIcon } from 'lucide-react'

import { formatObservationDate } from './data'
import type { Dataset } from './data'
import { fieldCategory } from './fieldStyles'
import type { FieldReview, RegistryRow } from './registry'
import { VerificationStatusLabel } from './RegistryView'

type Observation = Dataset['observations'][number]
type FieldCardProps = {
  row: RegistryRow | undefined
  observations: Dataset['observations']
  referenceObservation: Observation | undefined
  activeIndex: number
  onDateSelect: (index: number) => void
  onShowOnMap: () => void
  onReviewChange: (review: FieldReview) => void
  onClose: () => void
}

export function FieldCard({
  row,
  observations,
  referenceObservation,
  activeIndex,
  onDateSelect,
  onShowOnMap,
  onReviewChange,
  onClose,
}: FieldCardProps) {
  return (
    <section className="panel field-card" aria-labelledby="field-card-heading">
      <div className="panel-header field-card-heading">
        <h2 id="field-card-heading">Карточка поля</h2>
        {row && (
          <button
            type="button"
            className="field-close"
            aria-label="Закрыть карточку поля"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </div>

      {row ? (
        <div className="field-card-body">
          <div className="field-card-name">
            <h3>{row.field.properties.name}</h3>
            <span className="field-id" translate="no">{row.field.id}</span>
          </div>
          <div className="field-verification">
            <VerificationStatusLabel status={row.status} />
            <dl className="field-comparison">
              <div><dt>Сезон</dt><dd>{row.season}</dd></div>
              <div><dt>Заявлено</dt><dd>{row.declaredCrop ?? 'Нет декларации'}</dd></div>
              <div><dt>Демо-культура</dt><dd>{row.predictedCrop ?? 'Нет метки'}</dd></div>
            </dl>
            <p className="field-note">{row.reason}</p>
            {referenceObservation && (
              <p className="field-note">
                Снимок для сверки от <time dateTime={referenceObservation.date}>{formatObservationDate(referenceObservation.date)}</time>
                {' · '}
                {referenceObservation.stacUrl ? (
                  <a href={referenceObservation.stacUrl} target="_blank" rel="noreferrer">Источник Sentinel‑2</a>
                ) : 'Локальный снимок'}
              </p>
            )}
            <button type="button" className="action-button field-map-button" onClick={onShowOnMap}>
              <MapIcon aria-hidden="true" /> К полю на карте
            </button>
          </div>
          <div className="field-card-section">
            <h4>Снимки по датам</h4>
            <ol className="field-history">
              {observations.map((observation, index) => {
                const category = fieldCategory(observation.results[row.field.id])
                return (
                  <li key={observation.id}>
                    <button
                      type="button"
                      aria-pressed={index === activeIndex}
                      aria-label={`Открыть снимок от ${formatObservationDate(observation.date)}, ${category.label}`}
                      onClick={() => onDateSelect(index)}
                    >
                      <time dateTime={observation.date}>{formatObservationDate(observation.date)}</time>
                      <span className="crop-label">
                        <span className="crop-swatch" style={{ backgroundColor: category.color }} aria-hidden="true" />
                        {category.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
          <fieldset className="field-card-section field-review">
            <legend>Ручная проверка</legend>
            <label className="review-checkbox">
              <input
                type="checkbox"
                checked={row.review.checked}
                onChange={(event) => onReviewChange({ ...row.review, checked: event.currentTarget.checked })}
              />
              Проверено
            </label>
            <label className="review-comment">
              Комментарий
              <textarea
                rows={3}
                maxLength={1000}
                value={row.review.comment}
                onChange={(event) => onReviewChange({ ...row.review, comment: event.currentTarget.value })}
                aria-describedby="review-save-hint"
              />
            </label>
            <p id="review-save-hint" className="field-note">Отметка и комментарий сохраняются до смены набора или обновления страницы.</p>
          </fieldset>
        </div>
      ) : (
        <p className="field-empty">Выберите поле в реестре, списке, на карте или снимке.</p>
      )}
    </section>
  )
}
