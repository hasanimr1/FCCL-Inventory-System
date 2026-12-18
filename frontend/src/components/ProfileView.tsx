import React, { useState } from 'react';
import { UserAccount } from '../types/inventory.ts';
import { updateMyProfileApi, changeMyPinApi } from '../utils/apiService.ts';
import {
  UserCog,
  MapPin,
  Briefcase,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Shield,
  Save,
} from 'lucide-react';

interface ProfileViewProps {
  currentUser: UserAccount;
  onProfileUpdated: (updated: Partial<UserAccount>) => void;
}

const PLANT_LOCATIONS = [
  { value: 'plant-1', label: 'Plant 1 — Hattar' },
  { value: 'plant-2', label: 'Plant 2 — Wah' },
  { value: 'plant-3', label: 'Plant 3 — Dera Ghazi Khan' },
  { value: 'plant-4', label: 'Plant 4 — Nizampur' },
  { value: 'Head Office — Rawalpindi', label: 'Head Office — Rawalpindi' },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  onProfileUpdated,
}) => {
  const [location, setLocation] = useState<string>(currentUser.plantId || 'plant-1');
  const [designation, setDesignation] = useState<string>(
    currentUser.designation || currentUser.department || ''
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMessage, setPinMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);

    if (!designation.trim()) {
      setProfileMessage({ type: 'error', text: 'Designation is required.' });
      return;
    }

    setProfileSaving(true);
    try {
      const updated = await updateMyProfileApi({
        location: location.trim(),
        designation: designation.trim(),
      });
      onProfileUpdated({
        plantId: updated.plantId as UserAccount['plantId'],
        designation: updated.designation,
      });
      setProfileMessage({
        type: 'success',
        text: 'Profile (Location & Designation) updated successfully.',
      });
    } catch (err) {
      setProfileMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMessage(null);

    if (!/^\d{6}$/.test(currentPin)) {
      setPinMessage({ type: 'error', text: 'Current PIN must be exactly 6 digits.' });
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      setPinMessage({ type: 'error', text: 'New PIN must be exactly 6 digits.' });
      return;
    }
    if (newPin !== confirmPin) {
      setPinMessage({ type: 'error', text: 'New PIN and confirmation do not match.' });
      return;
    }

    setPinSaving(true);
    try {
      const res = await changeMyPinApi({ currentPin, newPin });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMessage({
        type: 'success',
        text: res.message || 'Your 6-digit PIN has been updated.',
      });
    } catch (err) {
      setPinMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update PIN.',
      });
    } finally {
      setPinSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
          <UserCog className="w-3.5 h-3.5 text-[#0c4228]" />
          <span>Account Settings</span>
        </div>
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
          My Profile &amp; Security PIN
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          Update your assigned plant location, designation, and 6-digit partial-authentication PIN.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile Details Card */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Profile Information</h2>
              <p className="text-[11px] text-slate-500">Update your location and designation</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#0c4228] border border-emerald-200 flex items-center gap-1">
              <Shield className="w-3 h-3" />
              {currentUser.role}
            </span>
          </div>

          {profileMessage && (
            <div
              className={`p-3 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                profileMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {profileMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{profileMessage.text}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                User ID
              </label>
              <input
                type="text"
                value={currentUser.username}
                disabled
                className="w-full text-xs font-mono font-bold bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-slate-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Employee Name
              </label>
              <input
                type="text"
                value={currentUser.fullName}
                disabled
                className="w-full text-xs font-semibold bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-slate-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Location</span>
            </label>
            <input
              type="text"
              list="fccl-location-options"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. plant-1 or Head Office — Rawalpindi"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0c4228]"
            />
            <datalist id="fccl-location-options">
              {PLANT_LOCATIONS.map((loc) => (
                <option key={loc.value} value={loc.value}>
                  {loc.label}
                </option>
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Designation</span>
            </label>
            <input
              type="text"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Network Engineer"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          <button
            type="submit"
            disabled={profileSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg transition cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>

        {/* Change 6-Digit PIN Card */}
        <form
          onSubmit={handleChangePin}
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[#0c4228]" />
              <span>Change 6-Digit PIN</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Used for partial-PIN challenge authentication at sign-in
            </p>
          </div>

          {pinMessage && (
            <div
              className={`p-3 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                pinMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {pinMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{pinMessage.text}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Current 6-Digit PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full text-xs font-mono tracking-widest border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              New 6-Digit PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full text-xs font-mono tracking-widest border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Confirm New 6-Digit PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full text-xs font-mono tracking-widest border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          <button
            type="submit"
            disabled={pinSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg transition cursor-pointer disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{pinSaving ? 'Updating PIN...' : 'Update PIN'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
