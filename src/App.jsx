import { useRef, useState } from "react";
import "./App.css";

const PAGE_SIZE = 50;
const MAX_COSINE_RESULTS = 200; // beyond this, nearest-neighbour results are mostly noise

function App() {
  const [query, setQuery] = useState("");
  const [model, setModel] = useState("boolean");
  const [vectorMethod, setVectorMethod] = useState("tfidf");
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(null); // null for cosine (no meaningful total)
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(null); // { q, mode } of the last search
  const inputRef = useRef(null);
  const requestId = useRef(0); // ignore responses that arrive after a newer search

  // The UI has two dropdowns; the API has one "mode": boolean | tfidf | cosine
  const mode = model === "boolean" ? "boolean" : vectorMethod;

  const runSearch = async (q, searchMode, offset) => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q, mode: searchMode, limit: PAGE_SIZE, offset });
      const res = await fetch(`/api/search?${params}`);
      if (!res.ok) {
        throw new Error(
          res.status === 429
            ? "Too many searches - wait a moment and try again."
            : "Search failed. Please try again."
        );
      }
      const data = await res.json();
      if (id !== requestId.current) return;

      setResults(prev => (offset === 0 ? data.results : [...prev, ...data.results]));
      setTotal(data.total);
      const loaded = offset + data.results.length;
      const limit = searchMode === "cosine" ? MAX_COSINE_RESULTS : data.total ?? 0;
      setHasMore(data.results.length === PAGE_SIZE && loaded < limit);
    } catch (e) {
      if (id === requestId.current) setError(e.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const handleSearch = () => {
    const q = query.trim();
    if (!q) return;
    setSearched({ q, mode });
    setResults([]);
    setTotal(null);
    setHasMore(false);
    runSearch(q, mode, 0);
    inputRef.current?.focus();
  };

  const loadMore = () => runSearch(searched.q, searched.mode, results.length);

  return (
      <div className="app">
    <h1>Pull that up, Jamie!</h1>
    {/* TOP RIGHT MODEL SWITCH */}
    <select
      className="model-toggle"
      value={model}
      onChange={e => setModel(e.target.value)}
    >
      <option value="boolean">Boolean</option>
      <option value="vector">Vectorial</option>
    </select>

    {/* VECTOR METHOD SWITCH (only show when model is vector) */}
    {model === "vector" && (
      <select
        className="vector-method-toggle"
        value={vectorMethod}
        onChange={e => setVectorMethod(e.target.value)}
      >
        <option value="tfidf">TF-IDF</option>
        <option value="cosine">Cosine Similarity</option>
      </select>
    )}

    {/* LOGO */}
    <img src="/logo.png" alt="Joe Rogan" className="logo" />

    {/* SEARCH BAR */}
     <div className="search-bar">
      <input
        ref={inputRef}
        type="text"
        autoFocus
        placeholder="search a podcast"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => e.key === "Enter" && handleSearch()}
      />
        <button onClick={handleSearch} className="arrow-btn">→</button>
      </div>

      {error && <p className="status error">{error}</p>}
      {loading && results.length === 0 && <p className="status">Searching…</p>}
      {!loading && !error && searched && results.length === 0 && (
        <p className="status">No results for “{searched.q}”.</p>
      )}
      {results.length > 0 && (
        <p className="result-count">
          {total === null
            ? `Top ${results.length} closest matches`
            : `Found ${total} result${total !== 1 ? "s" : ""}${total > results.length ? ` (showing ${results.length})` : ""}`}
        </p>
      )}


      <div className="results">
        {results.map(r => (
          <div key={r.id} className="card">
            {r.videoId ? (
              <a
                href={`https://www.youtube.com/watch?v=${r.videoId}&t=${Math.floor(r.startTime)}s`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  src={`https://img.youtube.com/vi/${r.videoId}/hqdefault.jpg`}
                  alt="thumbnail"
                />
              </a>
            ) : (
              <img
                src="/logo.png"
                alt="no thumbnail"
              />
            )}

            <div className="text">
              <h3>{r.videoTitle}</h3>
              <p className="time">
                ⏱ {new Date(r.startTime * 1000).toISOString().substr(11, 8)}
              </p>
              <p className="quote">“{r.text}”</p>
            </div>
          </div>
        ))}
      </div>

      {hasMore && (
        <button className="load-more" onClick={loadMore} disabled={loading}>
          {loading ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}

export default App;
