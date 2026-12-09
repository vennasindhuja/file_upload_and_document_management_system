import React, { useRef } from 'react';
import { Search, Upload, X } from 'lucide-react';

export default function TopSearchBar({ search, setSearch, onUploadClick, busy }) {
  const inputRef = useRef(null);

  const handleClear = () => {
    setSearch('');
    inputRef.current?.focus();
  };

  return (
    <div className="top-search-row">
      <div className="search-pill-container">
        <Search size={18} className="search-icon" />
        <input
          ref={inputRef}
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search documents by filename..."
          className="search-pill-input"
        />
        {Boolean(search) && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={handleClear}
            aria-label="Clear search"
            title="Clear search"
          >
            <X size={16} strokeWidth={2.2} />
          </button>
        )}
      </div>
      <button
        className="top-upload-btn"
        disabled={busy}
        onClick={onUploadClick}
      >
        <Upload size={16} />
        <span>{busy ? 'Uploading...' : 'Upload'}</span>
      </button>
    </div>
  );
}
