import React, { useState } from 'react';
import { Cloud, Eye, EyeOff } from 'lucide-react';

export default function CreatePasswordScreen({
  authError,
  authSuccess,
  setAuthError,
  setAuthSuccess,
  authBusy,
  onSubmit,
  onBack,
  onRequestResetLink,
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const passwordField = (name, label, value, setValue, visible, setVisible) => (
    <label>
      {label}
      <span className="password-field">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={event => {
            setValue(event.target.value);
            if (authError) setAuthError('');
            if (authSuccess) setAuthSuccess('');
          }}
          minLength={8}
          required
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(current => !current)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  );

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand">
          <div className="brand-icon"><Cloud size={22} /></div>
          <span>DocuVault</span>
        </div>
        <h1>Reset password</h1>
        <p>Enter your new password below to reset your account password.</p>
        <form onSubmit={onSubmit} noValidate>
          {passwordField(
            'newPassword',
            'New password',
            newPassword,
            setNewPassword,
            showNewPassword,
            setShowNewPassword,
          )}
          {passwordField(
            'confirmPassword',
            'Confirm new password',
            confirmPassword,
            setConfirmPassword,
            showConfirmPassword,
            setShowConfirmPassword,
          )}
          {authError && <div className="auth-error">{authError}</div>}
          {authSuccess && <div className="auth-success">{authSuccess}</div>}
          <button className="primary-btn" disabled={authBusy} type="submit">
            {authBusy ? 'Please wait…' : 'Reset Password'}
          </button>
        </form>
        <button
          className="auth-inline-link"
          type="button"
          onClick={onRequestResetLink}
        >
          Need a reset link? Request one
        </button>
        <button className="auth-switch" type="button" onClick={onBack}>
          Back to sign in
        </button>
      </div>
    </div>
  );
}
