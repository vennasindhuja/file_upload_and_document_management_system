import React from 'react';
import { X, Download } from 'lucide-react';
import { formatSize } from '../../utils/formatters';

export default function PreviewModal({ preview, onClose, previewUrl, downloadUrl }) {
  if (!preview) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="preview-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <b>{preview.originalName}</b>
            <span>{formatSize(Number(preview.fileSize))} · {preview.fileType}</span>
          </div>
          <button onClick={onClose}><X size={18} /></button>
        </div>
        {preview.fileType === 'application/pdf' ? (
          <iframe title="Document preview" src={previewUrl} />
        ) : (
          <img src={previewUrl} alt={preview.originalName} />
        )}
        <div className="modal-foot">
          <a className="primary-btn" href={downloadUrl}>
            <Download size={16} /> Download file
          </a>
        </div>
      </div>
    </div>
  );
}
