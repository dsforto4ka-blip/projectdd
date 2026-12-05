import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { fetchApiJson } from '../lib/api';
import { useAppStore } from '../lib/store';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../components/MotionPrimitives';

type AuthMode = 'register_otp' | 'register_email' | 'login_password' | 'email_link';

const AUTH_MODE_TABS: Array<{ id: AuthMode; label: string }> = [
  { id: 'register_email', label: 'Регистрация' },
  { id: 'login_password', label: 'Вход' },
  { id: 'register_otp', label: 'По коду' },
  { id: 'email_link', label: 'По ссылке' },
];

export function AuthPage() {
  const {
    firebaseUser,
    userPrivate,
    signInWithGoogle,
    sendEmailOtp,
    verifyEmailOtp,
    registerWithEmailAfterOtp,
    signInWithEmailPassword,
    sendPasswordlessEmailLink,
    completeEmailLinkIfPresent,
  } = useAuth();
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('register_email');
  const [otpBackendReady, setOtpBackendReady] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpStep, setOtpStep] = useState<'email' | 'code' | 'finish'>('email');
  const [linkSent, setLinkSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showFallbackSwitch, setShowFallbackSwitch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchApiJson<{ configured?: boolean }>('/api/email/status')
      .then((res) => {
        if (!active) return;
        const ready = Boolean(res.configured);
        setOtpBackendReady(ready);
        if (ready) setMode('register_otp');
      })
      .catch(() => {
        if (active) setOtpBackendReady(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (firebaseUser && userPrivate) {
      if (userPrivate.accountStatus === 'onboarding') {
        navigate('/onboarding', { replace: true });
      } else {
        navigate('/jobs', { replace: true });
      }
    }
  }, [firebaseUser, userPrivate, navigate]);

  useEffect(() => {
    completeEmailLinkIfPresent().catch((err) => {
      if (err instanceof Error) setErrorMsg(err.message);
    });
  }, [completeEmailLinkIfPresent]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      pushToast('success', 'Вход через Google выполнен.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось войти через Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowFallbackSwitch(false);
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Введите корректный адрес электронной почты.');
      return;
    }
    setLoading(true);
    try {
      const res = await sendEmailOtp(email);
      setOtpStep('code');
      setCooldown(res.cooldownSeconds || 60);
      pushToast('success', `6-значный код отправлен на ${email.trim().toLowerCase()}. Проверьте почту.`);
    } catch (err) {
      const typed = err as Error & { code?: string };
      setShowFallbackSwitch(true);
      setErrorMsg(typed.message || 'Не удалось отправить код на почту.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg('Введите 6 цифр из письма.');
      return;
    }
    setLoading(true);
    try {
      await verifyEmailOtp(email, otpCode);
      setOtpStep('finish');
      pushToast('success', 'Почта подтверждена! Придумайте имя и пароль для входа.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Неверный код подтверждения.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg('Пароль должен содержать минимум 6 символов.');
      return;
    }
    setLoading(true);
    try {
      await registerWithEmailAfterOtp(email, password, displayName);
      pushToast('success', 'Аккаунт создан! Письмо для подтверждения отправлено на почту.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось завершить регистрацию.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithEmailPassword(email, password);
      pushToast('success', 'Вы успешно вошли в аккаунт.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Неверная почта или пароль.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmailLink = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Введите корректный адрес электронной почты.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordlessEmailLink(email);
      setLinkSent(true);
      setMode('email_link');
      pushToast('success', `Ссылка для входа отправлена на ${email.trim().toLowerCase()}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отправить ссылку для входа.');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setShowFallbackSwitch(false);
    setLinkSent(false);
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12 sm:py-16">
      <div className="bg-white dark:bg-dark-surface border border-neutral-200 dark:border-dark-border rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-2 text-xs font-medium text-brand-text dark:text-brand">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Платформа для молодёжи 14–18 лет</span>
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold text-neutral-900 dark:text-white">
          Вход и регистрация в VibeWorking
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Регистрация доступна с 14 лет. Для участников 14–17 лет потребуется согласие родителя (ст. 26 ГК РФ).
        </p>

        <AnimatePresence>
          {errorMsg && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-2">
                <p>{errorMsg}</p>
                {showFallbackSwitch && (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => switchMode('register_email')}
                      className="font-semibold underline text-rose-900 dark:text-rose-100"
                    >
                      Регистрация по почте и паролю
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendEmailLink()}
                      className="font-semibold underline text-rose-900 dark:text-rose-100"
                    >
                      Отправить ссылку для входа
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-6">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-elevated text-sm font-semibold text-neutral-900 dark:text-white hover:bg-neutral-50 dark:hover:bg-dark-border/60 transition-colors disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Продолжить через Google</span>
          </button>
        </div>

        <div className="my-6 flex items-center gap-3 text-xs text-neutral-400">
          <div className="h-px flex-1 bg-neutral-200 dark:bg-dark-border" />
          <span>или по электронной почте</span>
          <div className="h-px flex-1 bg-neutral-200 dark:bg-dark-border" />
        </div>

        {/* Auth Mode Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-neutral-100 dark:bg-dark-input rounded-lg mb-5">
          {AUTH_MODE_TABS.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchMode(tab.id)}
                className={`relative py-2 px-2 text-xs font-medium rounded-md whitespace-nowrap ${
                  active
                    ? 'text-neutral-900 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="auth-mode-tab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-md bg-white dark:bg-dark-elevated shadow-sm"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode === 'register_otp' ? `otp-${otpStep}` : `${mode}-${linkSent ? 'sent' : 'form'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          >
        {/* Mode 0: Direct Email + Password Registration (works everywhere incl. GitHub Pages) */}
        {mode === 'register_email' && (
          <form onSubmit={handleCompleteRegistration} className="space-y-4">
            <div>
              <label htmlFor="direct-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Имя или псевдоним
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="direct-name"
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Артём Соколов"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <div>
              <label htmlFor="direct-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Электронная почта
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="direct-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ivan@yandex.ru"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <div>
              <label htmlFor="direct-password" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Пароль (от 6 символов)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="direct-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                После создания аккаунта отправим письмо для подтверждения почты.
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-sheen w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
            >
              <span>{loading ? 'Создание аккаунта...' : 'Зарегистрироваться'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        )}

        {/* Mode 1: Real 6-digit OTP registration (requires Node.js mail server) */}
        {mode === 'register_otp' && otpStep === 'email' && (
          <form onSubmit={handleSendOtp} className="space-y-4">
            {otpBackendReady === false && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                Отправка 6-значных кодов требует запущенного Node.js-сервера (GitHub Pages работает без сервера). Для мгновенной регистрации на GitHub Pages используйте вкладку «Регистрация» или «По ссылке».
              </div>
            )}
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Электронная почта
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ivan@yandex.ru"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                Отправим настоящий 6-значный код подтверждения на вашу почту (действует 10 минут).
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-sheen w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
            >
              <span>{loading ? 'Отправка письма...' : 'Получить код на почту'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        )}

        {mode === 'register_otp' && otpStep === 'code' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-lg border border-brand-border dark:border-brand/30 bg-brand-soft dark:bg-brand/10 p-3.5 text-xs text-brand-ink dark:text-neutral-100">
              Мы отправили 6-значный код на <strong>{email}</strong>. Проверьте папку «Входящие» или «Спам».
            </div>
            <div>
              <label htmlFor="otp-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Код из письма
              </label>
              <input
                id="otp-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input font-mono text-lg tracking-[0.35em] text-center text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover transition-colors disabled:opacity-50"
              >
                {loading ? 'Проверка...' : 'Подтвердить код'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpStep('email');
                  setOtpCode('');
                }}
                className="px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Изменить почту
              </button>
            </div>
            <div className="text-center">
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={handleSendOtp}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-text dark:text-brand hover:underline disabled:opacity-50 disabled:no-underline"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {cooldown > 0 ? `Отправить код повторно через ${cooldown} сек.` : 'Отправить код повторно'}
                </span>
              </button>
            </div>
          </form>
        )}

        {mode === 'register_otp' && otpStep === 'finish' && (
          <form onSubmit={handleCompleteRegistration} className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-brand-border dark:border-brand/30 bg-brand-soft dark:bg-brand/10 p-3 text-xs text-brand-ink dark:text-neutral-100">
              <CheckCircle2 className="w-4 h-4 text-brand-text dark:text-brand shrink-0" aria-hidden="true" />
              <span>Почта <strong>{email}</strong> подтверждена. Завершите создание аккаунта.</span>
            </div>
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Имя или псевдоним
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="reg-name"
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Артём Соколов"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Пароль (от 6 символов)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              {loading ? 'Создание аккаунта...' : 'Создать аккаунт'}
            </button>
          </form>
        )}

        {/* Mode 2: Email + Password Sign In */}
        {mode === 'login_password' && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Электронная почта
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ivan@yandex.ru"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              {loading ? 'Вход...' : 'Войти'}
            </button>
          </form>
        )}

        {/* Mode 3: Passwordless Firebase Email Link */}
        {mode === 'email_link' && !linkSent && (
          <form onSubmit={handleSendEmailLink} className="space-y-4">
            <div>
              <label htmlFor="link-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Электронная почта
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="link-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ivan@yandex.ru"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-300 dark:border-dark-border bg-white dark:bg-dark-input text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                Придёт письмо со ссылкой для быстрого входа без пароля (работает и на GitHub Pages).
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              <span>{loading ? 'Отправка ссылки...' : 'Отправить ссылку для входа'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        )}

        {mode === 'email_link' && linkSent && (
          <div className="rounded-xl border border-brand-border dark:border-brand/30 bg-brand-soft dark:bg-brand/10 p-4 text-sm text-brand-ink dark:text-neutral-100">
            <p className="font-semibold">Ссылка для входа отправлена на {email}</p>
            <p className="mt-1 text-xs leading-relaxed">
              Откройте письмо в этом же браузере и перейдите по ссылке, чтобы завершить вход.
            </p>
            <button
              type="button"
              onClick={() => setLinkSent(false)}
              className="mt-3 text-xs font-semibold text-brand-text dark:text-brand underline"
            >
              Указать другую почту
            </button>
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
