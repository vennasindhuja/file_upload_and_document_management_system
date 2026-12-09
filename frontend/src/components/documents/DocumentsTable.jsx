import React from 'react';
import { Eye, Download, Trash2, FileText } from 'lucide-react';
import { formatSize, dateText, iconFor } from '../../utils/formatters';

export default function DocumentsTable({
  documents,
  title,
  onPreview,
  onDownloadUrl,
  onDelete
}) {
  return (
    <section className="documents-section">
      <div className="section-heading list-heading">
        <div>
          <h2>
            {title}
            <span className="pill">{documents.length}</span>
          </h2>
          <p>Browse and manage your uploaded files.</p>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>NAME</th>
              <th>FILE TYPE</th>
              <th>SIZE</th>
              <th>CATEGORY</th>
              <th>UPLOADED</th>
              <th className="actions-head">ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {documents.map(d => (
              <tr key={d.id}>
                <td>
                  <div className="file-name">
                    <div className={`file-icon ${d.fileType?.includes('pdf') ? 'pdf-file' : 'image-file'}`}>
                      {iconFor(d.fileType)}
                    </div>
                    <div>
                      <b>{d.originalName}</b>
                      <small>Document #{d.id.slice(0, 8)}</small>
                    </div>
                  </div>
                </td>
                <td><span className="type-chip">{d.fileType?.split('/')[1]?.toUpperCase()}</span></td>
                <td>{formatSize(Number(d.fileSize))}</td>
                <td><span className="category-chip">{d.category}</span></td>
                <td>{dateText(d.uploadedAt)}</td>
                <td>
                  <div className="row-actions">
                    <button title="Preview" onClick={() => onPreview(d)}><Eye size={17} /></button>
                    <a title="Download" href={onDownloadUrl(d.id)}><Download size={17} /></a>
                    <button title="Delete" className="delete-btn" onClick={() => onDelete(d)}><Trash2 size={17} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!documents.length && (
              <tr>
                <td colSpan="6">
                  <div className="empty">
                    <div><FileText size={25} /></div>
                    <b>No documents found</b>
                    <span>Upload a file or try another search.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
