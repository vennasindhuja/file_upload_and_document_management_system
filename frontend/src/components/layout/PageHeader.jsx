import React from 'react';
import { Upload } from 'lucide-react';

export default function PageHeader({ breadcrumb, title, subtitle, onQuickUploadClick, busy }) {
  return (
    <div className="page-heading-row">
      <div>
        <div className="breadcrumb-text">{breadcrumb}</div>
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
      </div>
      <button
        className="quick-upload-btn"
        disabled={busy}
        onClick={onQuickUploadClick}
      >
        <Upload size={16} />
        <span>{busy ? 'Uploading...' : 'Quick Upload'}</span>
      </button>
    </div>
  );
}
