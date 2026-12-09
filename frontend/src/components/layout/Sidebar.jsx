import React from 'react';
import { Cloud, LayoutDashboard, FileText, Folder, Clock, BookOpen, LogOut } from 'lucide-react';
import { formatSize, MAX_STORAGE_BYTES } from '../../utils/formatters';

export default function Sidebar({
  activeTab,
  setActiveTab,
  totalDocs,
  totalBytes,
  userEmail,
  onLogout
}) {
  const storagePercent = Math.min(100, Math.max(0.5, (totalBytes / MAX_STORAGE_BYTES) * 100));

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon"><Cloud size={22} /></div>
        <span>DocuVault</span>
      </div>

      <nav className="side-nav">
        <button
          className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'all' ? 'active' : ''}`}
          onClick={() => setActiveTab('all')}
        >
          <FileText size={18} />
          <span>All Documents</span>
          <span className="count">{totalDocs}</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'categories' ? 'active' : ''}`}
          onClick={() => setActiveTab('categories')}
        >
          <Folder size={18} />
          <span>Categories</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'recent' ? 'active' : ''}`}
          onClick={() => setActiveTab('recent')}
        >
          <Clock size={18} />
          <span>Recent Files</span>
        </button>
        <a className="nav-item" href="/api-docs">
          <BookOpen size={18} />
          <span>API Docs</span>
        </a>
      </nav>

      {/* Storage Usage Widget at bottom of sidebar */}
      <div className="sidebar-footer">
        <div className="storage-widget">
          <div className="storage-widget-head">
            <b>Storage Usage</b>
          </div>
          <div className="storage-bar">
            <div className="storage-fill" style={{ width: `${storagePercent}%` }} />
          </div>
          <div className="storage-text">
            {formatSize(totalBytes)} of 500.00 MB used
          </div>
        </div>

        {/* User Profile Info */}
        <div className="user-profile-bar">
          <div className="user-avatar">V</div>
          <div className="user-info">
            <b>Venna Sindhuja</b>
            <span>{userEmail}</span>
          </div>
          <button className="logout-btn" title="Sign out" onClick={onLogout}>
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
