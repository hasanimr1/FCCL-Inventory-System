import React, { useState, useEffect, useRef } from 'react';
import { UserAccount, UserRole } from '../types/inventory.ts';
import { INITIAL_USERS, generatePositionChallenge } from '../utils/authService.ts';
import {
  lookupUserApi,
  requestChallengeApi,
  verifyLoginApi,
  UserLookupResult,
} from '../utils/apiService.ts';
import fcclLogo from '../Assets/FCCL logo.png';
import './LoginScreen.css';

interface LoginScreenProps {
  onLoginSuccess: (user: UserAccount) => void;
}

const CHALLENGE_TOTAL_SECONDS = 300; // 5:00 countdown

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || 'FC';
}

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [userIdInput, setUserIdInput] = useState<string>('FCCL-0001');
  const [lookupInfo, setLookupInfo] = useState<UserLookupResult | null>(null);
  const [challengePositions, setChallengePositions] = useState<number[]>([2, 4, 6]);
  const [challengeToken, setChallengeToken] = useState<string>('');
  const [digitInputs, setDigitInputs] = useState<Record<number, string>>({});
  const [showDigits, setShowDigits] = useState<boolean>(false);
  const [shuffles, setShuffles] = useState<number>(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(CHALLENGE_TOTAL_SECONDS);
  const [expired, setExpired] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [shake, setShake] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);
  const [userIdError, setUserIdError] = useState<string>('');

  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  // Lookup user identity chip when User ID changes
  useEffect(() => {
    const trimmed = userIdInput.trim();
    if (!trimmed) {
      setLookupInfo(null);
      return;
    }

    const timer = setTimeout(async () => {
      const res = await lookupUserApi(trimmed);
      if (res.found) {
        setLookupInfo(res);
        setIsLocked(!!res.isLocked);
        if (res.isLocked) {
          setBanner({
            type: 'error',
            text: 'This account is locked for 15 minutes. A System Admin can unlock it sooner.',
          });
        }
      } else {
        // Offline fallback check against INITIAL_USERS
        const localMatch = INITIAL_USERS.find(
          (u) => u.username.toLowerCase() === trimmed.toLowerCase()
        );
        if (localMatch) {
          setLookupInfo({
            found: true,
            userId: localMatch.username,
            fullName: localMatch.fullName,
            designation: localMatch.department,
            department: localMatch.department,
            role: localMatch.role,
            isActive: true,
            isLocked: false,
          });
        } else {
          setLookupInfo(null);
        }
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [userIdInput]);

  // Request a 3-digit challenge from the backend
  const loadChallenge = async (targetUserId: string) => {
    const trimmed = targetUserId.trim();
    if (!trimmed) return;

    setExpired(false);
    setDigitInputs({});
    setSecondsLeft(CHALLENGE_TOTAL_SECONDS);

    const chal = await requestChallengeApi(trimmed);
    if (chal.error) {
      setChallengeToken('');
      setChallengePositions(chal.positions || [1, 3, 5]);
      if (chal.locked) {
        setIsLocked(true);
      }
      setBanner({ type: 'error', text: chal.error });
    } else {
      setIsLocked(false);
      setChallengeToken(chal.challengeToken);
      setChallengePositions(chal.positions);
      setBanner(null);
    }
  };

  useEffect(() => {
    if (userIdInput.trim().length >= 3) {
      const t = setTimeout(() => {
        loadChallenge(userIdInput);
      }, 280);
      return () => clearTimeout(t);
    }
  }, [userIdInput]);

  // 5:00 countdown timer
  useEffect(() => {
    if (expired || isLocked) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [expired, isLocked, challengeToken]);

  const handleDigitChange = (pos: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(-1);
    setDigitInputs((prev) => ({ ...prev, [pos]: cleaned }));
    if (cleaned) {
      const idx = challengePositions.indexOf(pos);
      if (idx !== -1 && idx < challengePositions.length - 1) {
        const nextPos = challengePositions[idx + 1];
        inputRefs.current[nextPos]?.focus();
      }
    }
  };

  const handleDigitKeyDown = (pos: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const idx = challengePositions.indexOf(pos);
    if (e.key === 'Backspace' && !digitInputs[pos] && idx > 0) {
      const prevPos = challengePositions[idx - 1];
      setDigitInputs((prev) => ({ ...prev, [prevPos]: '' }));
      inputRefs.current[prevPos]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[challengePositions[idx - 1]]?.focus();
    } else if (e.key === 'ArrowRight' && idx < challengePositions.length - 1) {
      inputRefs.current[challengePositions[idx + 1]]?.focus();
    }
  };

  const handleDigitPaste = (startPos: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!text) return;
    e.preventDefault();
    const startIdx = challengePositions.indexOf(startPos);
    const updated = { ...digitInputs };
    for (let k = 0; k < text.length && startIdx + k < challengePositions.length; k++) {
      updated[challengePositions[startIdx + k]] = text[k];
    }
    setDigitInputs(updated);
  };

  const handleShuffle = async () => {
    if (shuffles >= 3 || isLocked) return;
    setShuffles((s) => s + 1);
    await loadChallenge(userIdInput);
    const firstPos = challengePositions[0];
    if (firstPos) inputRefs.current[firstPos]?.focus();
  };

  const triggerShake = () => {
    setShake(false);
    setTimeout(() => setShake(true), 10);
  };

  const allDigitsFilled = challengePositions.every((p) => /^\d$/.test(digitInputs[p] || ''));
  const canSubmit =
    !isLocked &&
    !expired &&
    !isSubmitting &&
    userIdInput.trim().length >= 3 &&
    allDigitsFilled;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setBanner(null);

    const fallbackUser: UserAccount =
      INITIAL_USERS.find((u) => u.username.toLowerCase() === userIdInput.trim().toLowerCase()) || {
        id: 'pending',
        username: userIdInput.trim(),
        fullName: lookupInfo?.fullName || userIdInput.trim(),
        designation: lookupInfo?.designation,
        role: (lookupInfo?.role as UserRole) || 'Employee',
        plantId: 'plant-1',
        department: lookupInfo?.department || 'IT Infrastructure',
        salt: '',
        digitHashes: [],
        failedAttempts: 0,
      };

    const result = await verifyLoginApi(
      fallbackUser,
      challengeToken,
      challengePositions,
      digitInputs
    );

    setIsSubmitting(false);

    if (result.success) {
      setBanner({ type: 'ok', text: 'Signed in! Loading your workspace...' });
      setTimeout(() => {
        onLoginSuccess(result.user || fallbackUser);
      }, 400);
      return;
    }

    triggerShake();
    if (result.locked) {
      setIsLocked(true);
      setDigitInputs({});
      setBanner({ type: 'error', text: result.message });
    } else if (result.expired) {
      setExpired(true);
      setBanner({ type: 'error', text: result.message });
    } else {
      setBanner({ type: 'error', text: result.message });
      await loadChallenge(userIdInput);
      const firstPos = challengePositions[0];
      if (firstPos) inputRefs.current[firstPos]?.focus();
    }
  };

  const posText =
    challengePositions.length === 3
      ? `${challengePositions[0]}, ${challengePositions[1]} and ${challengePositions[2]}`
      : challengePositions.join(', ');

  return (
    <div className="fccl-login-root">
      <div className="fccl-login-orb a" aria-hidden="true" />
      <div className="fccl-login-orb b" aria-hidden="true" />

      <div className="fccl-login-stage">
        <header className="fccl-login-head">
          <div className="fccl-login-mark fccl-login-glass">
            <img src={fcclLogo} alt="Fauji Cement Company Limited" />
          </div>
          <h1>FCCL IT Infrastructure Platform</h1>
          <p className="fccl-login-sub">Fauji Cement Company Limited</p>
        </header>

        <main className="fccl-login-card fccl-login-glass">
          <form onSubmit={handleSubmit} noValidate>
            {banner && (
              <div
                className={`fccl-login-banner ${banner.type === 'ok' ? 'ok' : ''}`}
                role="alert"
              >
                {banner.text}
                {expired && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="fccl-login-link"
                      onClick={() => loadChallenge(userIdInput)}
                    >
                      Get new digits
                    </button>
                  </>
                )}
              </div>
            )}

            <label className="fccl-login-lbl" htmlFor="fccl-user-id">
              User ID
            </label>
            <input
              id="fccl-user-id"
              className="fccl-login-input"
              type="text"
              autoComplete="username"
              placeholder="e.g. FCCL-0001"
              value={userIdInput}
              onChange={(e) => {
                setUserIdInput(e.target.value);
                setUserIdError('');
                setShuffles(0);
              }}
              onBlur={() => {
                if (!userIdInput.trim()) {
                  setUserIdError('Enter your assigned User ID (e.g. FCCL-0001).');
                }
              }}
              aria-invalid={!!userIdError}
            />
            {userIdError && <p className="fccl-login-err">{userIdError}</p>}

            {lookupInfo?.found && (
              <div className="fccl-login-chip">
                <div className="fccl-login-av">
                  {getInitials(lookupInfo.fullName || lookupInfo.userId || 'FC')}
                </div>
                <div className="fccl-login-who">
                  <b>{lookupInfo.fullName}</b>
                  <span>{lookupInfo.designation || lookupInfo.department || 'FCCL Employee'}</span>
                </div>
                {lookupInfo.role && <span className="fccl-login-pill">{lookupInfo.role}</span>}
              </div>
            )}

            <div className="fccl-login-sep" />

            <div className="fccl-login-row">
              <div>
                <h2 id="fccl-pin-heading">Enter digits {posText} of your PIN</h2>
                <p className="fccl-login-tiny">Your full 6-digit PIN is never sent.</p>
              </div>
              <button
                type="button"
                className="fccl-login-ghost"
                disabled={shuffles >= 3 || isLocked}
                onClick={handleShuffle}
                aria-label="Request different digits"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8" />
                  <path d="M18.5 2v4h-4M5.5 22v-4h4" />
                </svg>
                {shuffles >= 3 ? 'No more shuffles' : 'Shuffle'}
              </button>
            </div>

            <fieldset
              className={`fccl-login-rail ${shake ? 'fccl-login-shake' : ''}`}
              aria-labelledby="fccl-pin-heading"
            >
              {[1, 2, 3, 4, 5, 6].map((pos) => {
                const isActive = challengePositions.includes(pos);
                return (
                  <div key={pos} className={`fccl-login-slot ${isActive ? 'on' : ''}`}>
                    {isActive ? (
                      <input
                        ref={(el) => {
                          inputRefs.current[pos] = el;
                        }}
                        type={showDigits ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={1}
                        autoComplete="off"
                        aria-label={`Digit ${pos} of your PIN`}
                        disabled={isLocked || expired}
                        value={digitInputs[pos] || ''}
                        onChange={(e) => handleDigitChange(pos, e.target.value)}
                        onKeyDown={(e) => handleDigitKeyDown(pos, e)}
                        onPaste={(e) => handleDigitPaste(pos, e)}
                      />
                    ) : (
                      <div className="off" aria-hidden="true">
                        ·
                      </div>
                    )}
                    <small aria-hidden="true">{pos}</small>
                  </div>
                );
              })}
            </fieldset>

            <div className="fccl-login-timer">
              <div className="fccl-login-bar" aria-hidden="true">
                <i style={{ transform: `scaleX(${Math.max(0, secondsLeft) / CHALLENGE_TOTAL_SECONDS})` }} />
              </div>
              <span>Expires in</span>
              <span className={`fccl-login-t ${secondsLeft <= 30 ? 'low' : ''}`}>
                {formatTime(secondsLeft)}
              </span>
              <button
                type="button"
                className="fccl-login-link"
                aria-pressed={showDigits}
                onClick={() => setShowDigits((v) => !v)}
              >
                {showDigits ? 'Hide' : 'Show'}
              </button>
            </div>

            <button className="fccl-login-btn" type="submit" disabled={!canSubmit}>
              {isSubmitting ? 'Verifying...' : 'Verify and sign in'}
            </button>

            <p className="fccl-login-foot">
              Three failed attempts lock the account for 15 minutes.
              <br />
              Accounts are created and assigned by System Admin only.
            </p>
          </form>
        </main>
      </div>
    </div>
  );
};
