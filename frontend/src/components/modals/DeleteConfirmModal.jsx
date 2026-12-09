import React, { useEffect, useRef, useState } from 'react';
import { Cloud, Trash2 } from 'lucide-react';

export default function DeleteConfirmModal({ fileName, userName, onCancel, onConfirm }) {
  const [deleting, setDeleting] = useState(false);
  const cancelButtonRef = useRef(null);

  useEffect(() => {
    cancelButtonRef.current?.focus();
    const handleKeyDown = event => {
      if (event.key === 'Escape' && !deleting) onCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [deleting, onCancel]);

  async function confirmDelete() {
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="modal-backdrop delete-confirm-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget && !deleting) onCancel();
    }}>
      <section
        className="delete-confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-confirm-title"
        aria-describedby="delete-confirm-message"
      >
        <div className="delete-confirm-brand">
          <div className="brand-icon"><Cloud size={20} /></div>
          <h2 id="delete-confirm-title">DocuVault</h2>
        </div>
        <p id="delete-confirm-message">
          <b>{userName}</b>, do you want to delete '<b>{fileName}</b>'?
        </p>
        <div className="delete-confirm-actions">
          <button
            ref={cancelButtonRef}
            className="delete-cancel-btn"
            type="button"
            disabled={deleting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="delete-confirm-btn"
            type="button"
            disabled={deleting}
            onClick={confirmDelete}
          >
            <Trash2 size={16} />
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </section>
    </div>
  );
}
