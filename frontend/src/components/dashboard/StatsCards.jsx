import React from 'react';
import { Files, FileText, Image, HardDrive } from 'lucide-react';
import { formatSize } from '../../utils/formatters';

export default function StatsCards({ totalDocs, totalPdfs, totalImages, totalBytes }) {
  return (
    <section className="stats stats-four">
      <div className="stat-card">
        <div className="stat-icon blue"><Files size={20} /></div>
        <div>
          <span>Total Documents</span>
          <b>{totalDocs}</b>
        </div>
      </div>
      <div className="stat-card">
        <div className="stat-icon red"><FileText size={20} /></div>
        <div>
          <span>PDF Files</span>
          <b>{totalPdfs}</b>
        </div>
      </div>
      <div className="stat-card">
        <div className="stat-icon blue-soft"><Image size={20} /></div>
        <div>
          <span>Image Files</span>
          <b>{totalImages}</b>
        </div>
      </div>
      <div className="stat-card">
        <div className="stat-icon green"><HardDrive size={20} /></div>
        <div>
          <span>Storage Used</span>
          <b>{formatSize(totalBytes)}</b>
        </div>
      </div>
    </section>
  );
}
