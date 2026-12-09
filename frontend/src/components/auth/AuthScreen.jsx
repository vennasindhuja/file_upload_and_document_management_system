import React, { useState } from 'react';
import { Cloud, Eye, EyeOff } from 'lucide-react';

export default function AuthScreen({
  authMode,
  setAuthMode,
  email,
  setEmail,
  password,
  setPassword,
  emailValidation,
  verificationChallengeId,
  verifyingLink,
  onRequestLink,
  authError,
  authSuccess,
  setAuthError,
  authBusy,
  onSubmit,
  onRequestReset,
  resetSent
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const passwordField = (name, label, value, setValue, visible, setVisible, minLength = 8) => (
    <label>
      {label}
      <span className="password-field">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={e => setValue(e.target.value)}
          minLength={minLength}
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
        <h1>
          {authMode === 'login'
            ? 'Welcome back'
            : authMode === 'register'
            ? 'Create account'
            : 'Forgot password'}
        </h1>
        <p>
          {verifyingLink
            ? 'Verifying your email link…'
            : authMode === 'forgot'
            ? 'Enter your email address and we will send a password reset link.'
            : 'Sign in to upload, search, and manage your documents.'}
        </p>
        <form onSubmit={onSubmit} noValidate>
          <label>
            Email address
            <input
              name="email"
              type="email"
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                if (authError) setAuthError('');
              }}
              required
            />
          </label>
          {(authMode === 'login' || authMode === 'register') &&
            passwordField('password', 'Password', password, setPassword, showPassword, setShowPassword, authMode === 'register' ? 8 : 1)}
          {authMode === 'forgot' && resetSent && (
            <div className="auth-code-hint">If an account exists for this email, a reset link has been sent.</div>
          )}
          {authMode === 'login' && (
            <button
              type="button"
              className="auth-inline-link"
              onClick={() => {
                setAuthMode('reset');
                setAuthError('');
                setAuthSuccess('');
              }}
            >
              Forgot password?
            </button>
          )}
          {authMode === 'register' && (
            <>
              <label className="auth-checkbox">
                <input
                  name="emailValidation"
                  type="checkbox"
                  checked={emailValidation}
                  disabled={authBusy}
                  onChange={e => {
                    if (!e.target.checked) {
                      onRequestLink(false);
                      return;
                    }
                    const form = e.currentTarget.form;
                    if (!form.elements.email.validity.valid) {
                      setAuthError('Enter a valid email address.');
                      form.elements.email.focus();
                      return;
                    }
                    if (!form.elements.password.validity.valid) {
                      setAuthError('Enter your password before requesting a verification link.');
                      form.elements.password.focus();
                      return;
                    }
                    onRequestLink(true);
                  }}
                  required
                />
                <span>Email validation</span>
              </label>
              {verificationChallengeId && (
                <>
                  <span className="auth-code-hint">
                    A verification link was sent to <b>{email}</b>. Open the link in your email to verify and complete sign-up. It expires in 10 minutes.
                  </span>
                  <button
                    type="button"
                    className="auth-resend-btn"
                    disabled={authBusy}
                    onClick={() => onRequestLink(true)}
                  >
                    Send another link
                  </button>
                </>
              )}
            </>
          )}
          {authError && <div className="auth-error">{authError}</div>}
          {authSuccess && <div className="auth-success">{authSuccess}</div>}
          <button className="primary-btn" disabled={authBusy} type="submit">
            {verifyingLink
              ? 'Verifying link…'
              : authBusy
              ? 'Please wait…'
              : authMode === 'forgot'
              ? 'Send reset link'
              : authMode === 'reset'
              ? 'Update password'
              : authMode === 'register' && verificationChallengeId
              ? 'Resend verification link'
              : authMode === 'login'
              ? 'Sign in'
              : 'Send verification link'}
          </button>
        </form>
        <button
          className="auth-switch"
          onClick={() => {
            if (authMode === 'forgot' || authMode === 'reset') {
              setAuthMode('login');
            } else {
              setAuthMode(authMode === 'login' ? 'register' : 'login');
            }
            setAuthError('');
          }}
        >
          {authMode === 'login'
            ? 'Need an account? Sign up'
            : 'Back to sign in'}
        </button>
        <a className="auth-api-docs" href="/api-docs">Explore the API docs</a>
      </div>
    </div>
  );
}
