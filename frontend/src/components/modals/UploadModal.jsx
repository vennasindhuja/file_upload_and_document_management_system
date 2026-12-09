import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';

export default function UploadModal({
  open,
  onClose,
  uploadCategory,
  setUploadCategory,
  onBrowseClick,
  onDropFiles,
  busy
}) {
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}>
      <div className="upload-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <b>Upload documents</b>
            <span>Add PDF, JPG or PNG files to your workspace (max 5 MB / file)</span>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close upload dialog">
            <X size={18} />
          </button>
        </div>

        <div className="upload-modal-body">
          <div
            className={`dropzone ${dragging ? 'dropzone-active' : ''}`}
            onDragOver={e => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => {
              e.preventDefault();
              setDragging(false);
              onDropFiles(e.dataTransfer.files);
            }}
          >
            <div className="upload-circle"><Upload size={24} /></div>
            <b>Drag and drop files here</b>
            <span>or browse files from your computer</span>
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={onBrowseClick}
            >
              {busy ? 'Uploading...' : 'Browse files'}
            </button>
            <div className="supported">Supported formats: PDF, JPG, PNG · Max 5 MB per file</div>
          </div>

          <div className="category-select">
            <label htmlFor="modal-upload-category">Save in category</label>
            <input
              id="modal-upload-category"
              value={uploadCategory}
              onChange={e => setUploadCategory(e.target.value)}
              placeholder="e.g. Reports, Invoices, General"
              disabled={busy}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
