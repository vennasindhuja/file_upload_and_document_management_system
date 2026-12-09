import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import Sidebar from './components/layout/Sidebar';
import TopSearchBar from './components/layout/TopSearchBar';
import PageHeader from './components/layout/PageHeader';
import StatsCards from './components/dashboard/StatsCards';
import CategoriesSection from './components/dashboard/CategoriesSection';
import AnalyticsSection from './components/dashboard/AnalyticsSection';
import DocumentsTable from './components/documents/DocumentsTable';
import PreviewModal from './components/modals/PreviewModal';
import UploadModal from './components/modals/UploadModal';
import DeleteConfirmModal from './components/modals/DeleteConfirmModal';
import AuthScreen from './components/auth/AuthScreen';
import CreatePasswordScreen from './components/auth/CreatePasswordScreen';
import { API, buildSignedUrl } from './config/api';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('docusoace_token'));
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('admin@example.com');
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [password, setPassword] = useState('password123');
  const [emailValidation, setEmailValidation] = useState(false);
  const [verificationChallengeId, setVerificationChallengeId] = useState('');
  const [verifyingLink, setVerifyingLink] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [resetChallengeId, setResetChallengeId] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [docs, setDocs] = useState([]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'all' | 'categories' | 'recent'
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [uploadCategory, setUploadCategory] = useState('General');
  const [busy, setBusy] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notice, setNotice] = useState(null);
  const [preview, setPreview] = useState(null);
  const inputRef = useRef(null);
  const loadIdRef = useRef(0);

  // Authenticated API helper
  async function api(path, { retry = true, headers = {}, ...options } = {}) {
    const requestHeaders = { ...headers };
    if (token) requestHeaders.Authorization = `Bearer ${token}`;
    const response = await fetch(`${API}${path}`, { ...options, headers: requestHeaders });
    if (response.status === 401 && retry) {
      localStorage.removeItem('docusoace_token');
      localStorage.removeItem('docusoace_refresh');
      setAuthError('Your session expired. Please sign in again.');
      setToken(null);
    }
    return response;
  }

  const signedUrl = path => buildSignedUrl(path, token);

  useEffect(() => {
    if (!token) {
      setCurrentUserEmail('');
      return undefined;
    }

    let active = true;
    api('/auth/me')
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Could not load signed-in user (${response.status})`);
        }
        const user = await response.json();
        if (active) setCurrentUserEmail(user.email || '');
      })
      .catch(error => {
        if (active) {
          setNotice({ type: 'error', text: error.message });
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  function clearVerificationState() {
    setEmailValidation(false);
    setVerificationChallengeId('');
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const challengeId = params.get('challengeId');
    const linkToken = params.get('token');
    const passwordChallengeId = params.get('resetChallengeId');
    const passwordResetToken = params.get('resetToken');
    if (passwordChallengeId && passwordResetToken) {
      window.history.replaceState({}, '', window.location.pathname);
      localStorage.removeItem('docusoace_token');
      localStorage.removeItem('docusoace_refresh');
      setToken(null);
      setResetChallengeId(passwordChallengeId);
      setResetToken(passwordResetToken);
      setAuthMode('reset');
      setAuthError('');
      return;
    }
    if (!challengeId || !linkToken) return;

    window.history.replaceState({}, '', window.location.pathname);
    setAuthMode('register');
    setVerifyingLink(true);
    setAuthBusy(true);
    setAuthError('');

    fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ challengeId, token: linkToken }),
    })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || 'Email verification failed');
        if (!body.tokens?.accessToken) throw new Error('No access token returned');
        localStorage.setItem('docusoace_token', body.tokens.accessToken);
        if (body.tokens.refreshToken) localStorage.setItem('docusoace_refresh', body.tokens.refreshToken);
        setCurrentUserEmail(body.user?.email || '');
        setToken(body.tokens.accessToken);
        clearVerificationState();
      })
      .catch(error => {
        setAuthError(error.message);
      })
      .finally(() => {
        setVerifyingLink(false);
        setAuthBusy(false);
      });
  }, []);

  async function requestSignupLink(checked) {
    setAuthError('');
    if (!checked) {
      clearVerificationState();
      return;
    }

    setEmailValidation(true);
    setAuthBusy(true);
    try {
      const response = await fetch(`${API}/auth/register/request-link`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not send verification link');
      if (!body.challengeId) throw new Error('No verification challenge was returned');
      setVerificationChallengeId(body.challengeId);
    } catch (error) {
      if (!verificationChallengeId) clearVerificationState();
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function requestPasswordReset() {
    setAuthError('');
    setResetSent(false);
    setAuthBusy(true);
    try {
      const response = await fetch(`${API}/auth/password/request-reset`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not send password reset link');
      setResetSent(true);
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    const emailInput = event.currentTarget.elements.email;
    if (authMode === 'forgot') {
      if (!emailInput.validity.valid) {
        setAuthError('Enter a valid email address.');
        emailInput.focus();
        return;
      }
      await requestPasswordReset();
      return;
    }
    if (authMode === 'reset') {
      const newPasswordInput = event.currentTarget.elements.newPassword;
      const confirmPasswordInput = event.currentTarget.elements.confirmPassword;
      if (!newPasswordInput.value) {
        setAuthError('Enter a new password.');
        newPasswordInput.focus();
        return;
      }
      if (newPasswordInput.value.length < 8) {
        setAuthError('New password must be at least 8 characters.');
        newPasswordInput.focus();
        return;
      }
      if (!confirmPasswordInput.value) {
        setAuthError('Confirm your new password.');
        confirmPasswordInput.focus();
        return;
      }
      if (newPasswordInput.value !== confirmPasswordInput.value) {
        setAuthError('Passwords do not match.');
        confirmPasswordInput.focus();
        return;
      }
      if (!resetChallengeId || !resetToken) {
        setAuthError('Use the password reset link sent to your email before resetting your password.');
        return;
      }
      setAuthBusy(true);
      try {
        const response = await fetch(`${API}/auth/password/reset`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            challengeId: resetChallengeId,
            token: resetToken,
            newPassword: newPasswordInput.value,
          }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || 'Could not reset password');
        setAuthMode('login');
        setPassword('');
        setResetChallengeId('');
        setResetToken('');
        setAuthError('');
        setAuthSuccess('Password updated successfully. Sign in with your new password.');
        setResetSent(false);
      } catch (error) {
        setAuthError(error.message);
      } finally {
        setAuthBusy(false);
      }
      return;
    }
    const passwordInput = event.currentTarget.elements.password;
    if (!emailInput.validity.valid) {
      setAuthError('Enter a valid email address.');
      emailInput.focus();
      return;
    }
    if (!passwordInput.validity.valid) {
      setAuthError(authMode === 'register' ? 'Password must be at least 8 characters.' : 'Enter your password.');
      passwordInput.focus();
      return;
    }
    if (authMode === 'register') {
      await requestSignupLink(true);
      return;
    }

    setAuthBusy(true);
    try {
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const responseBody = await response.json();
      if (!response.ok) throw new Error(responseBody.message || 'Authentication failed');
      if (!responseBody.tokens?.accessToken) throw new Error('No access token returned');
      localStorage.setItem('docusoace_token', responseBody.tokens.accessToken);
      if (responseBody.tokens.refreshToken) localStorage.setItem('docusoace_refresh', responseBody.tokens.refreshToken);
      setCurrentUserEmail(responseBody.user?.email || email.trim());
      setToken(responseBody.tokens.accessToken);
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem('docusoace_token');
    localStorage.removeItem('docusoace_refresh');
    setCurrentUserEmail('');
    setToken(null);
    setDocs([]);
  }

  async function load() {
    const requestId = ++loadIdRef.current;
    try {
      const response = await api(`/documents?search=${encodeURIComponent(search)}`);
      if (!response.ok) throw new Error(`Could not load documents (HTTP ${response.status})`);
      const data = await response.json();
      if (requestId === loadIdRef.current) {
        setDocs(data.documents);
      }
    } catch (error) {
      if (requestId === loadIdRef.current) {
        const message = error instanceof TypeError
          ? 'Unable to reach the gateway. Check that it is running.'
          : error.message;
        setNotice({ type: 'error', text: message });
      }
    }
  }

  useEffect(() => {
    if (token) load();
  }, [search, token]);

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const invalid = files.find(
      f => !['application/pdf', 'image/jpeg', 'image/png'].includes(f.type) || f.size > 5 * 1024 * 1024
    );
    if (invalid) {
      setNotice({ type: 'error', text: `${invalid.name}: choose PDF, JPG, or PNG files up to 5 MB each.` });
      return;
    }
    const data = new FormData();
    files.forEach(f => data.append('files', f));
    setBusy(true);
    try {
      const targetCategory = uploadCategory.trim() || 'General';
      const response = await api(`/documents/upload?category=${encodeURIComponent(targetCategory)}`, {
        method: 'POST',
        body: data,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Upload failed');
      setNotice({ type: 'success', text: `${files.length} file(s) uploaded successfully.` });
      setShowUploadModal(false);
      await load();
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function removeDoc(doc) {
    try {
      const response = await api(`/documents/${doc.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Delete failed');
      setNotice({ type: 'success', text: 'Document deleted.' });
      load();
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    }
  }

  // Category statistics breakdown
  const categoryStats = useMemo(() => {
    const map = {};
    docs.forEach(d => {
      const cat = d.category || 'General';
      if (!map[cat]) map[cat] = { name: cat, count: 0, bytes: 0 };
      map[cat].count += 1;
      map[cat].bytes += Number(d.fileSize || 0);
    });
    if (!map['General']) {
      map['General'] = { name: 'General', count: 0, bytes: 0 };
    }
    return Object.values(map);
  }, [docs]);

  // Filtered documents list
  const visible = useMemo(() => {
    let list = docs;
    if (activeTab === 'recent') {
      list = [...docs].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    } else if (activeTab === 'categories' && selectedCategory !== 'All') {
      list = docs.filter(d => d.category === selectedCategory);
    }
    return list;
  }, [docs, activeTab, selectedCategory]);

  const totalBytes = docs.reduce((a, d) => a + Number(d.fileSize || 0), 0);
  const totalPdfs = docs.filter(d => d.fileType === 'application/pdf').length;
  const totalImages = docs.filter(d => d.fileType?.includes('image')).length;

  if (!token) {
    if (authMode === 'reset') {
      return (
        <CreatePasswordScreen
          authError={authError}
          authSuccess={authSuccess}
          setAuthError={setAuthError}
          setAuthSuccess={setAuthSuccess}
          authBusy={authBusy}
          onSubmit={submitAuth}
          onBack={() => {
            setAuthMode('login');
            setResetChallengeId('');
            setResetToken('');
            setAuthError('');
          }}
          onRequestResetLink={() => {
            setAuthMode('forgot');
            setAuthError('');
            setAuthSuccess('');
          }}
        />
      );
    }
    return (
      <AuthScreen
        authMode={authMode}
        setAuthMode={mode => {
          setAuthMode(mode);
          clearVerificationState();
        }}
        email={email}
        setEmail={value => {
          setEmail(value);
          clearVerificationState();
        }}
        password={password}
        setPassword={value => {
          setPassword(value);
          clearVerificationState();
        }}
        emailValidation={emailValidation}
        verificationChallengeId={verificationChallengeId}
        verifyingLink={verifyingLink}
        onRequestLink={requestSignupLink}
        authError={authError}
        setAuthError={setAuthError}
        authBusy={authBusy}
        onSubmit={submitAuth}
        resetSent={resetSent}
      />
    );
  }

  const getHeading = () => {
    switch (activeTab) {
      case 'all':
        return {
          breadcrumb: 'Home > All Documents',
          title: 'All Documents',
          subtitle: 'Browse and manage all uploaded documents in your library',
        };
      case 'categories':
        return {
          breadcrumb: 'Home > Categories',
          title: 'Categories',
          subtitle: 'Organize and filter your documents by category',
        };
      case 'recent':
        return {
          breadcrumb: 'Home > Recent Files',
          title: 'Recent Files',
          subtitle: 'Quick access to recently uploaded documents',
        };
      default:
        return {
          breadcrumb: 'Home > Dashboard',
          title: 'Dashboard',
          subtitle: 'An overview of your document library',
        };
    }
  };

  const { breadcrumb, title, subtitle } = getHeading();

  return (
    <div className="app-shell">
      {/* Hidden file input for uploads */}
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        onChange={e => uploadFiles(e.target.files)}
      />

      {/* 1. Sidebar Component */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        totalDocs={docs.length}
        totalBytes={totalBytes}
        userEmail={email}
        onLogout={logout}
      />

      {/* Main Content Area */}
      <main className="main">
        {/* 2. Top Search Bar Component */}
        <TopSearchBar
          search={search}
          setSearch={setSearch}
          onUploadClick={() => setShowUploadModal(true)}
          busy={busy}
        />

        {/* Notice Toast */}
        {notice && (
          <div className={`notice ${notice.type}`}>
            <span>{notice.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}</span>
            {notice.text}
            <button onClick={() => setNotice(null)}><X size={16} /></button>
          </div>
        )}

        {/* 3. Page Header Component */}
        <PageHeader
          breadcrumb={breadcrumb}
          title={title}
          subtitle={subtitle}
          onQuickUploadClick={() => setShowUploadModal(true)}
          busy={busy}
        />

        {/* 4. Stats Cards Component */}
        <StatsCards
          totalDocs={docs.length}
          totalPdfs={totalPdfs}
          totalImages={totalImages}
          totalBytes={totalBytes}
        />

        {/* 5. Dashboard Graphs */}
        {activeTab === 'dashboard' && <AnalyticsSection docs={docs} />}

        {/* 5. Categories Section Component */}
        {(activeTab === 'dashboard' || activeTab === 'categories') && (
          <CategoriesSection
            selectedCategory={selectedCategory}
            onSelectCategory={catName => {
              setSelectedCategory(catName);
              if (catName !== 'All') setUploadCategory(catName);
            }}
            categoryStats={categoryStats}
            totalDocs={docs.length}
            totalBytes={totalBytes}
          />
        )}

        {/* 6. Documents Table Component */}
        <DocumentsTable
          documents={visible}
          title={
            activeTab === 'recent'
              ? 'Recent uploads'
              : selectedCategory === 'All'
              ? 'Your documents'
              : `${selectedCategory} documents`
          }
          onPreview={setPreview}
          onDownloadUrl={id => signedUrl(`/documents/${id}/download`)}
          onDelete={setDeleteTarget}
        />

        <footer>DocuVault · Document Management System</footer>
      </main>

      {/* 8. Preview Modal Component */}
      <PreviewModal
        preview={preview}
        onClose={() => setPreview(null)}
        previewUrl={preview ? signedUrl(`/documents/${preview.id}/preview`) : ''}
        downloadUrl={preview ? signedUrl(`/documents/${preview.id}/download`) : ''}
      />

      {deleteTarget && (
        <DeleteConfirmModal
          fileName={deleteTarget.originalName}
          userName={(currentUserEmail || email).split('@')[0]}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const doc = deleteTarget;
            await removeDoc(doc);
            setDeleteTarget(null);
          }}
        />
      )}

      {/* 9. Upload Modal with Browse Files */}
      <UploadModal
        open={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        uploadCategory={uploadCategory}
        setUploadCategory={setUploadCategory}
        onBrowseClick={() => inputRef.current?.click()}
        onDropFiles={uploadFiles}
        busy={busy}
      />
    </div>
  );
}
