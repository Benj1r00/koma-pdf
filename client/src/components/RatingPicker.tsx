import styles from "./RatingPicker.module.scss";

interface RatingPickerProps {
  value: number | null;
  disabled?: boolean;
  onChange: (rating: number | null) => void;
}

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function RatingPicker({ value, disabled = false, onChange }: RatingPickerProps) {
  return (
    <div className={styles.wrapper}>
      <div className={styles.scores} role="group" aria-label="Оцінка від 1 до 10">
        {SCORES.map((score) => {
          const isActive = value === score;
          return (
            <button
              key={score}
              type="button"
              className={`${styles.scoreButton} ${isActive ? styles.scoreButtonActive : ""}`}
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => onChange(isActive ? null : score)}
            >
              {score}
            </button>
          );
        })}
      </div>

      {value !== null && (
        <button
          type="button"
          className={styles.clearButton}
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          Скинути
        </button>
      )}
    </div>
  );
}
