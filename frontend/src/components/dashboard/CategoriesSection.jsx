import React from 'react';
import { Files, Folder } from 'lucide-react';
import { formatSize } from '../../utils/formatters';

export default function CategoriesSection({
  selectedCategory,
  onSelectCategory,
  categoryStats,
  totalDocs,
  totalBytes
}) {
  return (
    <section className="categories-overview-panel">
      <div className="section-heading">
        <div>
          <h2>Categories</h2>
          <p>Filter documents by category</p>
        </div>
        {selectedCategory !== 'All' && (
          <button
            className="view-all-btn"
            onClick={() => onSelectCategory('All')}
          >
            Show all ({totalDocs})
          </button>
        )}
      </div>
      <div className="categories-grid">
        <div
          className={`category-card ${selectedCategory === 'All' ? 'active-cat-card' : ''}`}
          onClick={() => onSelectCategory('All')}
        >
          <div className="category-card-head">
            <div className="category-card-icon"><Files size={18} /></div>
            <div>
              <b>All Documents</b>
              <span>{totalDocs} {totalDocs === 1 ? 'file' : 'files'}</span>
            </div>
          </div>
          <div className="category-card-meta">
            <span className="cat-size">{formatSize(totalBytes)}</span>
            <span className="cat-action">{selectedCategory === 'All' ? '● Selected' : 'View files →'}</span>
          </div>
        </div>

        {categoryStats.map(cat => {
          const isActive = selectedCategory === cat.name;
          return (
            <div
              key={cat.name}
              className={`category-card ${isActive ? 'active-cat-card' : ''}`}
              onClick={() => onSelectCategory(cat.name)}
            >
              <div className="category-card-head">
                <div className="category-card-icon"><Folder size={18} /></div>
                <div>
                  <b>{cat.name}</b>
                  <span>{cat.count} {cat.count === 1 ? 'file' : 'files'}</span>
                </div>
              </div>
              <div className="category-card-meta">
                <span className="cat-size">{formatSize(cat.bytes)}</span>
                <span className="cat-action">{isActive ? '● Selected' : 'View files →'}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
