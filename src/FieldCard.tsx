import { formatObservationDate } from './data'
import type { Dataset } from './data'
import { fieldCategory } from './fieldStyles'

type FieldCardProps = {
  field: Dataset['fields']['features'][number] | undefined
  observations: Dataset['observations']
  activeIndex: number
  onDateSelect: (index: number) => void
  onClose: () => void
}

export function FieldCard({
  field,
  observations,
  activeIndex,
  onDateSelect,
  onClose,
}: FieldCardProps) {
  return (
    <section className="panel field-card" aria-labelledby="field-card-heading">
      <div className="panel-header field-card-heading">
        <h2 id="field-card-heading">Выбранное поле</h2>
        {field && (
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

      {field ? (
        <div className="field-card-body">
          <div className="field-card-name">
            <h3>{field.properties.name}</h3>
            <span className="field-id" translate="no">{field.id}</span>
          </div>
          <p className="field-note">Культура назначена в демонстрационных целях.</p>
          <ol className="field-history" aria-label="История наблюдений поля">
            {observations.map((observation, index) => {
              const category = fieldCategory(observation.results[field.id])
              const details = (
                <>
                  <time dateTime={observation.date}>{formatObservationDate(observation.date)}</time>
                  <span className="crop-label">
                    <span className="crop-swatch" style={{ backgroundColor: category.color }} aria-hidden="true" />
                    {category.label}
                  </span>
                </>
              )
              return (
                <li key={observation.id}>
                  {observations.length === 1 ? (
                    <div className="field-observation">{details}</div>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={index === activeIndex}
                      onClick={() => onDateSelect(index)}
                    >
                      {details}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      ) : (
        <p className="field-empty">Выберите поле на карте, снимке или в списке.</p>
      )}
    </section>
  )
}
