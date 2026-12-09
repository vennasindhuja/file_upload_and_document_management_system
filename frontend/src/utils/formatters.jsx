import React from 'react';
import { Image, FileText } from 'lucide-react';

export const MAX_STORAGE_BYTES = 500 * 1024 * 1024; // 500 MB

export const formatSize = n => {
  if (!n || n === 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export const dateText = d =>
  new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const iconFor = type =>
  type?.includes('image') ? <Image size={18} /> : <FileText size={18} />;
