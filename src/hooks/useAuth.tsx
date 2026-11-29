import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendSignInLinkToEmail,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import {
  createParentConsentDoc,
  createUserAccountDocs,
  generateId,
  handleFirestoreError,
  OperationType,
  updateUserPrivateDoc,
  updatePublicProfileDoc,
} from '../lib/firestoreService';
import { ADMIN_BOOTSTRAP_EMAIL, evaluateAgeFromDob } from '../lib/rules';
import { useAppStore } from '../lib/store';
import type { PublicProfile, UserPrivate, UserRole } from '../types';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  isAdmin: boolean;
  userPrivate: UserPrivate | null;
  publicProfile: PublicProfile | null;
  signInWithGoogle: () => Promise<void>;
  sendEmailOtp: (email: string) => Promise<{ cooldownSeconds: number }>;
  verifyEmailOtp: (email: string, code: string) => Promise<string>;
  registerWithEmailAfterOtp: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithEmailPassword: (email: string, password: string) => Promise<void>;
  sendPasswordlessEmailLink: (email: string) => Promise<void>;
  completeEmailLinkIfPresent: (fallbackEmail?: string) => Promise<boolean>;
  completeOnboarding: (payload: {
    displayName: string;
    role: UserRole;
    dob: string;
    parentEmail?: string;
  }) => Promise<{ status: UserPrivate['accountStatus']; consentId?: string; parentEmailSent?: boolean }>;
  switchRole: (nextRole: UserRole) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const EMAIL_STORAGE_KEY = 'vibeworking_email_for_signin';

function mapFirebaseAuthError(error: unknown, fallback: string): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Аккаунт с этой почтой уже зарегистрирован. Перейдите на вкладку «Вход по паролю» или войдите через Google.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Неверная электронная почта или пароль.';
    case 'auth/weak-password':
      return 'Пароль слишком простой. Используйте минимум 6 символов.';
    case 'auth/too-many-requests':
      return 'Слишком много попыток. Подождите немного и попробуйте снова.';
    case 'auth/operation-not-allowed':
      return 'Вход по почте не включён в настройках Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/unauthorized-domain':
      return 'Этот домен ещё не добавлен в Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/popup-closed-by-user':
      return 'Окно входа через Google было закрыто до завершения авторизации.';
    default:
      return error instanceof Error && error.message ? error.message : fallback;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [liveUserPrivate, setLiveUserPrivate] = useState<UserPrivate | null>(null);
  const [livePublicProfile, setLivePublicProfile] = useState<PublicProfile | null>(null);
  const [liveAdminClaim, setLiveAdminClaim] = useState(false);

  const pushToast = useAppStore((s) => s.pushToast);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setLiveUserPrivate(null);
        setLivePublicProfile(null);
        setLiveAdminClaim(false);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;

    const ensureUserDocs = async () => {
      try {
        const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (!userSnap.exists() && active) {
          const defaultName = (
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            'Новый участник'
          ).slice(0, 80);
          const initialPrivate: UserPrivate = {
            uid: firebaseUser.uid,
            email: (firebaseUser.email || '').slice(0, 200),
            displayName: defaultName,
            role: 'freelancer',
            ageGroup: 'unverified',
            parentalConsentStatus: 'not_required',
            accountStatus: 'onboarding',
            walletBalance: 25000,
            escrowHeld: 0,
            earnedBalance: 0,
            emailVerified: firebaseUser.emailVerified,
            idVerified: false,
            isBanned: false,
            savedJobIds: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          const initialPublic: PublicProfile = {
            uid: firebaseUser.uid,
            displayName: defaultName,
            photoURL: (firebaseUser.photoURL || '').slice(0, 500),
            role: 'freelancer',
            ageGroupLabel: 'Unverified',
            bio: '',
            skills: [],
            portfolio: [],
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow',
            availability: 'weekends',
            rating: 0,
            reviewCount: 0,
            completedJobs: 0,
            idVerified: false,
            emailVerified: firebaseUser.emailVerified,
            accountStatus: 'onboarding',
            updatedAt: new Date().toISOString(),
          };
          await createUserAccountDocs(initialPrivate, initialPublic);
        }

        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (active) {
          setLiveAdminClaim(
            adminSnap.exists() ||
              (firebaseUser.email === ADMIN_BOOTSTRAP_EMAIL && firebaseUser.emailVerified)
          );
        }
      } catch (err) {
        console.error('Auth bootstrap check:', err);
      } finally {
        if (active) setAuthReady(true);
      }
    };

    ensureUserDocs();

    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) setLiveUserPrivate(snap.data() as UserPrivate);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
    );

    const unsubProfile = onSnapshot(
      doc(db, 'profiles', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) setLivePublicProfile(snap.data() as PublicProfile);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `profiles/${firebaseUser.uid}`)
    );

    return () => {
      active = false;
      unsubUser();
      unsubProfile();
    };
  }, [firebaseUser]);

  useEffect(() => {
    if (!firebaseUser || !liveUserPrivate || !livePublicProfile) return;
    if (liveUserPrivate.accountStatus !== livePublicProfile.accountStatus) {
      updatePublicProfileDoc(firebaseUser.uid, {
        accountStatus: liveUserPrivate.accountStatus,
      }).catch(() => {});
    }
  }, [firebaseUser, liveUserPrivate, livePublicProfile]);

  const userPrivate = useMemo(() => (firebaseUser ? liveUserPrivate : null), [firebaseUser, liveUserPrivate]);
  const publicProfile = useMemo(() => (firebaseUser ? livePublicProfile : null), [firebaseUser, livePublicProfile]);
  const isAdmin = firebaseUser ? liveAdminClaim : false;

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error, 'Не удалось войти через Google.'));
    }
  };

  const sendEmailOtp = async (email: string): Promise<{ cooldownSeconds: number }> => {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      error?: string;
      cooldownSeconds?: number;
    };
    if (!res.ok || !data.ok) {
      const err = new Error(data.error || 'Не удалось отправить код на почту.') as Error & { code?: string };
      if (data.code) err.code = data.code;
      throw err;
    }
    return { cooldownSeconds: data.cooldownSeconds || 60 };
  };

  const verifyEmailOtp = async (email: string, code: string): Promise<string> => {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      verificationToken?: string;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.verificationToken) {
      throw new Error(data.error || 'Неверный код подтверждения.');
    }
    return data.verificationToken;
  };

  const registerWithEmailAfterOtp = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<void> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim().slice(0, 80) || cleanEmail.split('@')[0];
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      await sendEmailVerification(cred.user).catch(() => {});
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error, 'Не удалось завершить регистрацию по почте.'));
    }
  };

  const signInWithEmailPassword = async (email: string, password: string): Promise<void> => {
    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error, 'Не удалось войти по почте и паролю.'));
    }
  };

  const sendPasswordlessEmailLink = async (email: string): Promise<void> => {
    const cleanEmail = email.trim().toLowerCase();
    const basePath = `${window.location.origin}${window.location.pathname}`;
    const actionCodeSettings = {
      url: `${basePath}?finishEmailSignIn=1`,
      handleCodeInApp: true,
    };
    try {
      await sendSignInLinkToEmail(auth, cleanEmail, actionCodeSettings);
      try {
        window.localStorage.setItem(EMAIL_STORAGE_KEY, cleanEmail);
      } catch {
        // Ignore storage errors
      }
    } catch (error) {
      throw new Error(
        mapFirebaseAuthError(
          error,
          'Не удалось отправить ссылку для входа. Убедитесь, что в Firebase Console включён метод Email link (passwordless sign-in).'
        )
      );
    }
  };

  const completeEmailLinkIfPresent = async (fallbackEmail?: string): Promise<boolean> => {
    if (!isSignInWithEmailLink(auth, window.location.href)) return false;
    let savedEmail = fallbackEmail || '';
    try {
      savedEmail = window.localStorage.getItem(EMAIL_STORAGE_KEY) || savedEmail;
    } catch {
      // Ignore storage errors
    }
    if (!savedEmail) {
      throw new Error('Введите вашу почту повторно, чтобы подтвердить вход по ссылке из письма.');
    }
    await signInWithEmailLink(auth, savedEmail, window.location.href);
    try {
      window.localStorage.removeItem(EMAIL_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    return true;
  };

  const completeOnboarding = async (payload: {
    displayName: string;
    role: UserRole;
    dob: string;
    parentEmail?: string;
  }): Promise<{ status: UserPrivate['accountStatus']; consentId?: string; parentEmailSent?: boolean }> => {
    if (!firebaseUser || !userPrivate) throw new Error('Требуется вход в аккаунт.');

    const cleanName = payload.displayName.trim().slice(0, 80);
    if (!cleanName) throw new Error('Укажите отображаемое имя.');

    const evalRes = evaluateAgeFromDob(payload.dob);

    let consentId: string | undefined;
    let cleanParentEmail: string | undefined;
    let parentEmailSent = false;

    if (evalRes.ageGroup === '14_17') {
      cleanParentEmail = (payload.parentEmail || '').trim().toLowerCase();
      if (!cleanParentEmail || !cleanParentEmail.includes('@')) {
        throw new Error('Для участников 14–17 лет нужен корректный адрес почты родителя или опекуна.');
      }
      if (cleanParentEmail === userPrivate.email.toLowerCase()) {
        throw new Error('Почта родителя должна отличаться от вашей собственной.');
      }
      consentId = generateId('consent');
      await createParentConsentDoc({
        id: consentId,
        teenUid: userPrivate.uid,
        teenName: cleanName,
        parentEmail: cleanParentEmail,
        status: 'pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await fetch('/api/notifications/parent-consent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            parentEmail: cleanParentEmail,
            teenName: cleanName,
            consentId,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { sent?: boolean };
        parentEmailSent = Boolean(data.sent);
      } catch {
        parentEmailSent = false;
      }
    }

    const privatePatch: Partial<UserPrivate> = {
      displayName: cleanName,
      role: payload.role,
      dob: payload.dob,
      ageGroup: evalRes.ageGroup,
      parentalConsentStatus: evalRes.parentalConsentStatus,
      accountStatus: evalRes.accountStatus,
      ...(cleanParentEmail ? { parentEmail: cleanParentEmail } : {}),
      ...(consentId ? { parentConsentId: consentId } : {}),
    };

    const publicPatch: Partial<PublicProfile> = {
      displayName: cleanName,
      role: payload.role,
      ageGroupLabel: evalRes.ageGroupLabel,
      accountStatus: evalRes.accountStatus,
    };

    await updateUserPrivateDoc(firebaseUser.uid, privatePatch);
    await updatePublicProfileDoc(firebaseUser.uid, publicPatch);

    return { status: evalRes.accountStatus, consentId, parentEmailSent };
  };

  const switchRole = async (nextRole: UserRole) => {
    if (!firebaseUser || !userPrivate) return;
    await updateUserPrivateDoc(firebaseUser.uid, { role: nextRole });
    await updatePublicProfileDoc(firebaseUser.uid, { role: nextRole });
    pushToast(
      'success',
      nextRole === 'client' ? 'Включён режим заказчика.' : 'Включён режим исполнителя.'
    );
  };

  const logout = async () => {
    if (firebaseUser) {
      await signOut(auth);
    }
    pushToast('info', 'Вы вышли из аккаунта.');
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        isAdmin,
        userPrivate,
        publicProfile,
        signInWithGoogle,
        sendEmailOtp,
        verifyEmailOtp,
        registerWithEmailAfterOtp,
        signInWithEmailPassword,
        sendPasswordlessEmailLink,
        completeEmailLinkIfPresent,
        completeOnboarding,
        switchRole,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
