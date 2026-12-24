import { RefreshCw, Star } from 'lucide-react';
import { useApp } from '../app/store';

export function QuoteBlock() {
  const showQuotes = useApp((s) => s.settings.layout.showQuotes);
  const mode = useApp((s) => s.settings.quotes.mode);
  const displayQuote = useApp((s) => s.displayQuote);
  const displayMantra = useApp((s) => s.displayMantra);
  const quotes = useApp((s) => s.quotes);
  const cycleQuote = useApp((s) => s.cycleQuote);
  const toggleFavoriteQuote = useApp((s) => s.toggleFavoriteQuote);
  const setModal = useApp((s) => s.setModal);

  if (!showQuotes) return null;

  // Resolve against the freshest quote rows so edits and deletes reflect immediately.
  const quote = displayQuote ? quotes.find((q) => q.id === displayQuote.id) ?? null : null;
  const mantra = mode === 'both' ? (displayMantra ? quotes.find((q) => q.id === displayMantra.id) ?? null : null) : null;
  const activeId = quote?.id ?? null;

  if (!quote && !mantra) return null;

  return (
    <figure className="quote-block" aria-label="Daily inspiration">
      {mantra && (
        <div className="quote-mantra" key={`m-${mantra.id}`}>
          {mantra.text}
        </div>
      )}
      {quote && (
        <>
          <blockquote className="quote-text" key={`q-${quote.id}`}>
            “{quote.text}”
          </blockquote>
          <figcaption className="quote-author">
            {quote.author ? <span>{quote.author}</span> : <span>Nook</span>}
            <span className="quote-actions">
              <button
                type="button"
                className={`icon-btn ${quote.is_favorite ? 'is-active' : ''}`}
                onClick={() => void toggleFavoriteQuote(quote.id)}
                aria-label={quote.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                data-tip={quote.is_favorite ? 'Favorited' : 'Favorite'}
              >
                <Star fill={quote.is_favorite ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void cycleQuote()}
                aria-label="Show another quote"
                data-tip="Another"
              >
                <RefreshCw />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModal('quotes')}
                aria-label="Manage quotes and mantras"
                data-tip="Library"
              >
                <span className="tiny" style={{ fontWeight: 700, letterSpacing: '0.02em' }}>
                  {quotes.length}
                </span>
              </button>
            </span>
          </figcaption>
        </>
      )}
      {!quote && mantra && (
        <div className="quote-actions" style={{ marginTop: 2 }}>
          <button type="button" className="icon-btn" onClick={() => void cycleQuote()} aria-label="Show another mantra" data-tip="Another">
            <RefreshCw />
          </button>
          <button type="button" className="icon-btn" onClick={() => setModal('quotes')} aria-label="Manage quotes and mantras" data-tip="Library">
            <span className="tiny" style={{ fontWeight: 700 }}>
              {quotes.length}
            </span>
          </button>
        </div>
      )}
      {activeId == null && null}
    </figure>
  );
}
