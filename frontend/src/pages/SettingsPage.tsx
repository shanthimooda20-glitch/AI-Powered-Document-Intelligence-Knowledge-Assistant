import React, { useEffect, useState } from 'react';
import { HardDrive, KeyRound, Palette, User } from 'lucide-react';
import { userService } from '../services/apiServices';
import type { ThemePreference, UserProfile } from '../types';
import { formatBytes, formatDateTime } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export function SettingsPage() {
  const { updateUser } = useAuth();
  const { setTheme } = useTheme();
  const { showToast } = useToast();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    userService
      .getProfile()
      .then((data) => {
        setProfile(data);
        setFullName(data.fullName);
        setThemePref(data.themePreference);
      })
      .catch((err) => showToast(extractErrorMessage(err, 'Failed to load profile'), 'error'));
  }, [showToast]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await userService.updateProfile({
        fullName: fullName.trim(),
        themePreference: themePref,
      });
      setProfile(updated);
      setTheme(updated.themePreference);
      updateUser({
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email,
        role: updated.role,
        themePreference: updated.themePreference,
      });
      showToast('Profile settings saved', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await userService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      showToast(res.message, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const storagePct = profile && profile.storageQuotaBytes > 0
    ? Math.min(100, Math.round((profile.storageUsedBytes / profile.storageQuotaBytes) * 100))
    : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings & Profile</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your account information, theme, password, and document storage quota.
        </p>
      </div>

      {/* Profile & Theme */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-indigo-500" />
          <h2 className="text-base font-semibold">Profile & Appearance</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="settings-name" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Full Name
            </label>
            <input
              id="settings-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Email Address
            </label>
            <input
              type="text"
              disabled
              value={profile?.email || ''}
              className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800"
            />
          </div>
        </div>

        <div>
          <label htmlFor="settings-theme" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Palette className="h-3.5 w-3.5" /> Theme Preference
          </label>
          <select
            id="settings-theme"
            value={themePref}
            onChange={(e) => setThemePref(e.target.value as ThemePreference)}
            className="w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="system">System Default</option>
            <option value="light">Light Mode</option>
            <option value="dark">Dark Mode</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {savingProfile ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Storage & Account Info */}
      {profile && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-semibold">Storage & Account Info</h2>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span>
              Used {formatBytes(profile.storageUsedBytes)} of {formatBytes(profile.storageQuotaBytes)}
            </span>
            <span className="text-xs text-slate-500">{profile.documentCount} document(s)</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-indigo-600" style={{ width: `${storagePct}%` }} />
          </div>
          <p className="text-xs text-slate-500">
            Role: {profile.role} · Member since {formatDateTime(profile.createdAt)}
          </p>
        </div>
      )}

      {/* Change Password */}
      <form
        onSubmit={handleChangePassword}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-amber-500" />
          <h2 className="text-base font-semibold">Change Password</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingPassword}
          className="rounded-xl border border-slate-200 bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
        >
          {savingPassword ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
