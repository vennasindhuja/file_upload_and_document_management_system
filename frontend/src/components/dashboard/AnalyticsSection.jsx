import React, { useMemo } from 'react';

const CATEGORY_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

function buildConicGradient(slices) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) return '#e2e8f0';

  let current = 0;
  const stops = slices
    .filter(s => s.value > 0)
    .map(s => {
      const start = current;
      const pct = (s.value / total) * 100;
      current += pct;
      return `${s.color} ${start.toFixed(2)}% ${current.toFixed(2)}%`;
    });

  return `conic-gradient(${stops.join(', ')})`;
}

export default function AnalyticsSection({ docs }) {
  const { totalPdfs, totalImages, totalTyped, pdfPct, imgPct, typePieBg, categorySlices, categoryPieBg } = useMemo(() => {
    const pdfs = docs.filter(d => d.fileType === 'application/pdf').length;
    const images = docs.filter(d => d.fileType?.includes('image')).length;
    const typedSum = pdfs + images;

    const typeSlices = [
      { label: 'PDF', value: pdfs, color: '#ef4444' },
      { label: 'Images', value: images, color: '#2563eb' },
    ];

    const catMap = {};
    docs.forEach(d => {
      const name = d.category || 'General';
      catMap[name] = (catMap[name] || 0) + 1;
    });

    const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
    const catSlices = catEntries.map(([label, value], idx) => ({
      label,
      value,
      pct: docs.length ? Math.round((value / docs.length) * 100) : 0,
      color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
    }));

    return {
      totalPdfs: pdfs,
      totalImages: images,
      totalTyped: typedSum,
      pdfPct: typedSum ? Math.round((pdfs / typedSum) * 100) : 0,
      imgPct: typedSum ? Math.round((images / typedSum) * 100) : 0,
      typePieBg: buildConicGradient(typeSlices),
      categorySlices: catSlices,
      categoryPieBg: buildConicGradient(catSlices),
    };
  }, [docs]);

  return (
    <section className="analytics-grid">
      <div className="analytics-card">
        <div className="analytics-head">
          <h3>File type distribution</h3>
          <span className="analytics-sub">{totalTyped} total</span>
        </div>

        <div className="pie-layout">
          <div
            className="pie-chart"
            style={{ background: typePieBg }}
            role="img"
            aria-label={`PDF ${pdfPct}%, Images ${imgPct}%`}
          />
          <div className="pie-legend">
            <div className="legend-item">
              <span className="legend-dot pdf-dot" />
              <span>PDF ({totalPdfs})</span>
              <small>{pdfPct}%</small>
            </div>
            <div className="legend-item">
              <span className="legend-dot img-dot" />
              <span>Images ({totalImages})</span>
              <small>{imgPct}%</small>
            </div>
          </div>
        </div>
      </div>

      <div className="analytics-card">
        <div className="analytics-head">
          <h3>Documents by category</h3>
          <span className="analytics-sub">{docs.length} files</span>
        </div>

        <div className="pie-layout">
          <div
            className="pie-chart"
            style={{ background: categoryPieBg }}
            role="img"
            aria-label="Documents by category pie chart"
          />
          <div className="pie-legend">
            {categorySlices.length > 0 ? (
              categorySlices.map(slice => (
                <div key={slice.label} className="legend-item">
                  <span className="legend-dot" style={{ background: slice.color }} />
                  <span>{slice.label} ({slice.value})</span>
                  <small>{slice.pct}%</small>
                </div>
              ))
            ) : (
              <div className="analytics-sub">No documents uploaded yet</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
