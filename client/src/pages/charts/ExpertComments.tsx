import { useState } from 'react';
import { MessageSquareText, Save, Trash2 } from 'lucide-react';
import { errorText, type ExpertComment } from '../../api';
import { fmtDateTime } from '../../format';
import { Button, FormError, Skeleton } from '../../components/ui';

interface Props {
  comments: ExpertComment[] | undefined;
  loading: boolean;
  /** Зберегти оцінку: якщо графік ще не збережено, спершу зберігається графік */
  onAdd: (text: string) => Promise<unknown>;
  onDelete: (id: number) => void;
  saving: boolean;
  error: unknown;
}

/** Експертна оцінка під графіком (с. 28-29) та історія коментарів з датою. */
export function ExpertComments({ comments, loading, onAdd, onDelete, saving, error }: Props) {
  const [text, setText] = useState('');
  return (
    <section className="card">
      <div className="card-head">
        <div className="card-head-text">
          <h2>Експертна оцінка</h2>
          <span className="caption">
            Характер зміни, періоди максимуму і мінімуму і чим вони пояснюються, зв'язок з погодою чи виробництвом, попередні висновки
          </span>
        </div>
      </div>
      <div className="card-body comments">
        <label className="field">
          <span className="sr-only">Текст експертної оцінки</span>
          <textarea
            className="input textarea"
            rows={4}
            value={text}
            placeholder="Кілька речень оцінки графіка"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="comments-actions">
          <FormError message={error ? errorText(error) : null} />
          <Button
            size="sm"
            variant="primary"
            icon={Save}
            loading={saving}
            disabled={!text.trim()}
            onClick={() => onAdd(text.trim()).then(() => setText(''))}
          >
            Зберегти оцінку
          </Button>
        </div>
        {loading ? (
          <ul className="comment-list" aria-hidden>
            {[0, 1].map((i) => (
              <li key={i} className="comment">
                <Skeleton width={120} />
                <Skeleton width="90%" />
              </li>
            ))}
          </ul>
        ) : comments?.length ? (
          <ul className="comment-list" aria-label="Історія коментарів">
            {comments.map((c, i) => (
              <li key={c.id} className="comment">
                <div className="comment-meta">
                  <MessageSquareText size={14} strokeWidth={1.75} aria-hidden />
                  <span>{fmtDateTime(c.createdAt)}</span>
                  {i === 0 && <span className="comment-current">поточна оцінка</span>}
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Видалити коментар"
                    title="Видалити"
                    onClick={() => window.confirm('Видалити цей коментар?') && onDelete(c.id)}
                  >
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
                <p>{c.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Оцінок ще немає. Перша збережена оцінка зберігає і сам графік.</p>
        )}
      </div>
    </section>
  );
}
