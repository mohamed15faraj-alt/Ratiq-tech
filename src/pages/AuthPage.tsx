import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Phone,
  Sun,
  User,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useStore } from '../context/StoreContext';
import { HERO_IMAGE } from '../data/catalogData';
import {
  confirmPasswordReset,
  fetchGoogleAuthConfig,
  loginAccount,
  loginWithGoogleCredential,
  registerAccount,
  requestPasswordReset,
  type GoogleAuthConfig,
} from '../lib/authApi';

type AuthMode = 'login' | 'signup' | 'forgot';
type ForgotStep = 'request' | 'verify';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_black' | 'filled_blue';
      size?: 'large' | 'medium' | 'small';
      width?: number;
      text?: 'signin_with' | 'signup_with' | 'continue_with';
      shape?: 'rectangular' | 'pill';
      locale?: string;
    }
  ) => void;
  prompt: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  labelEn: string;
  labelAr: string;
} {
  if (!password) {
    return { score: 0, labelEn: '', labelAr: '' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;

  const clamped = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, { en: string; ar: string }> = {
    1: { en: 'Weak — use 8+ characters with numbers', ar: 'ضعيفة — استخدم 8 أحرف وأرقام على الأقل' },
    2: { en: 'Fair — add uppercase or a symbol', ar: 'متوسطة — أضف أحرفاً كبيرة أو رمزاً' },
    3: { en: 'Strong password', ar: 'كلمة مرور قوية' },
    4: { en: 'Very strong password', ar: 'كلمة مرور قوية جداً' },
  };
  return {
    score: clamped,
    labelEn: labels[clamped].en,
    labelAr: labels[clamped].ar,
  };
}

function GoogleMark() {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

export function AuthPage() {
  const {
    lang,
    toggleLang,
    theme,
    toggleTheme,
    authRedirectPage,
    completeAuth,
    continueAsGuest,
    navigate,
  } = useStore();

  const handleReturnHome = () => {
    continueAsGuest();
    navigate('home');
  };

  const [mode, setMode] = useState<AuthMode>('login');
  const [forgotStep, setForgotStep] = useState<ForgotStep>('request');

  // Sign Up fields
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Log In fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Forgot / Reset Password fields
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  // Submission & Feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [heroError, setHeroError] = useState(false);

  // Google Identity Services state
  const [googleConfig, setGoogleConfig] = useState<GoogleAuthConfig>({
    configured: false,
    clientId: null,
  });
  const [gisReady, setGisReady] = useState(false);
  const googleBtnHostRef = useRef<HTMLDivElement>(null);

  const strength = useMemo(
    () => evaluatePasswordStrength(signupPassword),
    [signupPassword]
  );

  const passwordsMatch =
    confirmPassword.length > 0 && signupPassword === confirmPassword;
  const passwordsMismatch =
    confirmPassword.length > 0 && signupPassword !== confirmPassword;

  const clearFeedback = () => {
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const switchMode = (next: AuthMode) => {
    clearFeedback();
    setMode(next);
    if (next === 'forgot') {
      setForgotStep('request');
      if (loginIdentifier.trim() && !forgotIdentifier.trim()) {
        setForgotIdentifier(loginIdentifier.trim());
      }
    }
  };

  // Load Google OAuth public Client ID config from server
  useEffect(() => {
    let active = true;
    fetchGoogleAuthConfig().then((cfg) => {
      if (!active) return;
      const envClientId =
        cfg.clientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '';
      setGoogleConfig({
        configured: cfg.configured && Boolean(envClientId),
        clientId: envClientId || null,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (!response.credential) {
        setErrorMessage(
          lang === 'ar'
            ? 'تعذر استلام رمز التحقق من Google.'
            : 'Could not receive Google sign-in token.'
        );
        return;
      }
      clearFeedback();
      setSubmitting(true);
      try {
        const session = await loginWithGoogleCredential(response.credential);
        completeAuth(session.user, session.token);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'فشل تسجيل الدخول بحساب Google.'
            : 'Google Sign-In failed.'
        );
      } finally {
        setSubmitting(false);
      }
    },
    [completeAuth, lang]
  );

  // Dynamically load Google Identity Services script only if server has GOOGLE_CLIENT_ID configured
  useEffect(() => {
    if (!googleConfig.configured || !googleConfig.clientId) return;

    const existing = document.getElementById('ratiq-gis-script') as HTMLScriptElement | null;
    if (window.google?.accounts?.id) {
      setGisReady(true);
      return;
    }
    if (existing) {
      existing.addEventListener('load', () => setGisReady(true));
      return;
    }

    const script = document.createElement('script');
    script.id = 'ratiq-gis-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setGisReady(true);
    document.head.appendChild(script);
  }, [googleConfig]);

  // Render official GIS button inside host container when configured & ready
  useEffect(() => {
    if (
      mode === 'forgot' ||
      !gisReady ||
      !googleConfig.configured ||
      !googleConfig.clientId ||
      !googleBtnHostRef.current ||
      !window.google?.accounts?.id
    ) {
      return;
    }

    const host = googleBtnHostRef.current;
    host.replaceChildren();

    window.google.accounts.id.initialize({
      client_id: googleConfig.clientId,
      callback: handleGoogleCredential,
    });

    window.google.accounts.id.renderButton(host, {
      theme: theme === 'dark' ? 'filled_black' : 'outline',
      size: 'large',
      width: Math.min(420, host.clientWidth || 360),
      text: mode === 'signup' ? 'signup_with' : 'continue_with',
      shape: 'rectangular',
      locale: lang,
    });
  }, [gisReady, googleConfig, handleGoogleCredential, mode, theme, lang]);

  const handleFallbackGoogleClick = () => {
    clearFeedback();
    if (googleConfig.configured && window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
      return;
    }
    setInfoMessage(
      lang === 'ar'
        ? 'تسجيل الدخول عبر Google جاهز للتفعيل فور إضافة معرّف العميل GOOGLE_CLIENT_ID في إعدادات الخادم.'
        : 'Google Sign-In is ready on the backend — add GOOGLE_CLIENT_ID in your server environment to enable live Google authentication.'
    );
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (fullName.trim().length < 2) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى إدخال الاسم الكامل.'
          : 'Please enter your full name.'
      );
      return;
    }
    if (signupPassword.length < 8) {
      setErrorMessage(
        lang === 'ar'
          ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.'
          : 'Password must be at least 8 characters long.'
      );
      return;
    }
    if (signupPassword !== confirmPassword) {
      setErrorMessage(
        lang === 'ar'
          ? 'كلمتا المرور غير متطابقتين.'
          : 'Passwords do not match.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const session = await registerAccount({
        fullName: fullName.trim(),
        email: signupEmail.trim(),
        phone: signupPhone.trim(),
        password: signupPassword,
        confirmPassword,
      });
      completeAuth(session.user, session.token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'تعذر إنشاء الحساب.'
          : 'Could not create account.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف وكلمة المرور.'
          : 'Please enter your email or phone number and password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginAccount({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });
      completeAuth(session.user, session.token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'بيانات الدخول غير صحيحة.'
          : 'Invalid email/phone or password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!forgotIdentifier.trim()) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف المسجل.'
          : 'Please enter your registered email address or phone number.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(forgotIdentifier.trim());
      setInfoMessage(
        lang === 'ar'
          ? 'إذا كان هناك حساب مطابق، فقد تم إصدار رمز تحقق من 6 أرقام صالح لمدة 15 دقيقة.'
          : res.message
      );
      setForgotStep('verify');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'تعذر إرسال رمز الاستعادة.'
          : 'Could not request a reset code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!/^\d{6}$/.test(resetCode.trim())) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى إدخال رمز تحقق مكوّن من 6 أرقام.'
          : 'Please enter the 6-digit verification code.'
      );
      return;
    }
    if (resetNewPassword.length < 8) {
      setErrorMessage(
        lang === 'ar'
          ? 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.'
          : 'New password must be at least 8 characters.'
      );
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setErrorMessage(
        lang === 'ar'
          ? 'كلمتا المرور غير متطابقتين.'
          : 'Passwords do not match.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset({
        identifier: forgotIdentifier.trim(),
        code: resetCode.trim(),
        newPassword: resetNewPassword,
        confirmPassword: resetConfirmPassword,
      });
      setLoginIdentifier(forgotIdentifier.trim());
      setLoginPassword('');
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setMode('login');
      setForgotStep('request');
      setInfoMessage(
        lang === 'ar'
          ? 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.'
          : 'Password updated successfully. You can now log in.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'رمز التحقق غير صحيح أو منتهي الصلاحية.'
          : 'Invalid or expired verification code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const editorialPoints = [
    {
      num: '01.',
      titleEn: 'Tripoli Hardware Fulfillment',
      titleAr: 'تجهيز مباشر من طرابلس',
      descEn: 'Dual LYD / USD pricing.',
      descAr: 'التسعير بالدينار الليبي والدولار.',
    },
    {
      num: '02.',
      titleEn: 'Order History & Saved Addresses',
      titleAr: 'سجل الطلبات والعناوين المحفوظة',
      descEn: 'Track active shipments, reorder parts, and manage Libyan delivery addresses.',
      descAr: 'تتبع شحناتك النشطة وأعد طلب القطع وأدر عناوين التوصيل بسهولة.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink-primary transition-colors duration-150">
      {/* Top Utility Strip: Logo (mobile) + Language & Theme Controls */}
      <header className="w-full border-b border-hairline bg-surface/90 backdrop-blur-sm">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleReturnHome}
              aria-label={lang === 'ar' ? 'العودة إلى الصفحة الرئيسية - رتق' : 'Return to Ratiq home'}
              className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent rounded-sm shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
            >
              <BrandMark variant="horizontal" size="sm" />
            </button>
            <span className="hidden sm:inline text-xs font-mono-tech text-ink-secondary border-s border-hairline ps-3">
              {lang === 'ar' ? 'بوابة تسجيل الدخول ' : 'Log in to Ratiq'}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded border border-hairline bg-subtle text-ink-primary hover:border-accent font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded border border-hairline bg-subtle text-ink-primary hover:border-accent font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
                  <span>{lang === 'ar' ? 'فاتح' : 'Light'}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
                  <span>{lang === 'ar' ? 'داكن' : 'Dark'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Architectural Split Viewport */}
      <main className="flex-1 flex items-center">
        <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-8 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Brand & Editorial Showcase (Desktop Primary Column) */}
            <section className="hidden lg:flex lg:col-span-5 flex-col gap-6">
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleReturnHome}
                  aria-label={lang === 'ar' ? 'العودة إلى الصفحة الرئيسية - رتق' : 'Return to Ratiq home'}
                  className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent rounded-sm cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <BrandMark variant="horizontal" size="lg" />
                </button>
                <h1 className="text-3xl font-bold tracking-tight text-ink-primary leading-tight">
                  {lang === 'ar'
                    ? 'متجر رتق للأجهزة والأنظمة الاحترافية في ليبيا'
                    : 'Precision IT hardware & enterprise systems for Libya.'}
                </h1>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  {lang === 'ar'
                    ? 'سجّل الدخول للوصول إلى حسابك وطلباتك وعناوين التوصيل، أو أنشئ حساباً جديداً للبدء مباشرة.'
                    : 'Sign in to access your saved Libyan delivery addresses and order history, or create a new account in seconds.'}
                </p>
              </div>

              {!heroError && (
                <div className="rounded-lg overflow-hidden border border-hairline bg-subtle aspect-[16/10]">
                  <img
                    src={HERO_IMAGE}
                    alt={
                      lang === 'ar'
                        ? 'معدات وحواسيب رتق'
                        : 'Ratiq computing hardware showcase'
                    }
                    referrerPolicy="no-referrer"
                    onError={() => setHeroError(true)}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="divide-y divide-hairline border-t border-b border-hairline">
                {editorialPoints.map((pt) => (
                  <div key={pt.num} className="py-3 flex items-baseline gap-3">
                    <span className="font-mono-tech text-xs font-bold text-accent-text shrink-0">
                      {pt.num}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink-primary">
                        {lang === 'ar' ? pt.titleAr : pt.titleEn}
                      </div>
                      <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                        {lang === 'ar' ? pt.descAr : pt.descEn}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Right Authentication Form Column */}
            <section className="lg:col-span-7 w-full max-w-lg mx-auto">
              <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-6">
                {authRedirectPage === 'checkout' && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border border-accent/40 bg-accent/10 text-xs font-semibold text-ink-primary">
                    <Lock className="w-4 h-4 text-accent-text shrink-0" aria-hidden="true" />
                    <span>
                      {lang === 'ar'
                        ? 'يرجى تسجيل الدخول أو إنشاء حساب لإتمام عملية الشراء.'
                        : 'Sign in or create an account to continue to checkout.'}
                    </span>
                  </div>
                )}

                {/* Mode Header & Segmented Switcher */}
                {mode !== 'forgot' ? (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
                        {mode === 'login'
                          ? lang === 'ar'
                            ? 'تسجيل الدخول إلى رتق'
                            : 'Log in to Ratiq'
                          : lang === 'ar'
                          ? 'إنشاء حساب جديد'
                          : 'Create your Ratiq account'}
                      </h2>
                      <p className="text-xs sm:text-sm text-ink-secondary">
                        {mode === 'login'
                          ? lang === 'ar'
                            ? 'أدخل بريدك الإلكتروني أو رقم هاتفك وكلمة المرور للمتابعة.'
                            : 'Use your email address or phone number to enter the store.'
                          : lang === 'ar'
                          ? 'أدخل بياناتك أدناه للتسجيل السريع في متجر رتق.'
                          : 'Fill in your details below to register for the store.'}
                      </p>
                    </div>

                    <div
                      role="tablist"
                      aria-label={lang === 'ar' ? 'خيارات الدخول' : 'Authentication mode'}
                      className="grid grid-cols-2 p-1 rounded-md bg-subtle border border-hairline"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'login'}
                        onClick={() => switchMode('login')}
                        className={`h-9 rounded text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          mode === 'login'
                            ? 'bg-surface text-ink-primary shadow-xs border border-hairline'
                            : 'text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {lang === 'ar' ? 'تسجيل الدخول' : 'Log In'}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'signup'}
                        onClick={() => switchMode('signup')}
                        className={`h-9 rounded text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          mode === 'signup'
                            ? 'bg-surface text-ink-primary shadow-xs border border-hairline'
                            : 'text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {lang === 'ar' ? 'إنشاء حساب' : 'Sign Up'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
                      <span>
                        {lang === 'ar' ? 'العودة إلى تسجيل الدخول' : 'Back to Log In'}
                      </span>
                    </button>
                    <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
                      {lang === 'ar' ? 'استعادة كلمة المرور' : 'Reset your password'}
                    </h2>
                    <p className="text-xs sm:text-sm text-ink-secondary">
                      {forgotStep === 'request'
                        ? lang === 'ar'
                          ? 'أدخل بريدك الإلكتروني أو رقم هاتفك المسجل لإصدار رمز تحقق من 6 أرقام.'
                          : 'Enter your registered email address or phone number to request a 6-digit verification code.'
                        : lang === 'ar'
                        ? 'أدخل رمز التحقق المكون من 6 أرقام واختر كلمة مرور جديدة.'
                        : 'Enter the 6-digit verification code and set your new password.'}
                    </p>
                  </div>
                )}

                {/* Accessible Status & Error Alerts (Icon + Text, never hue-only) */}
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-xs leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {infoMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 p-3 rounded-md border border-accent/40 bg-accent/10 text-ink-primary text-xs leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{infoMessage}</span>
                  </div>
                )}

                {/* LOG IN FORM */}
                {mode === 'login' && (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="login-identifier"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar'
                          ? 'البريد الإلكتروني أو رقم الهاتف'
                          : 'Email Address or Phone Number'}
                      </label>
                      <div className="relative">
                        <Mail
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="login-identifier"
                          type="text"
                          required
                          autoComplete="username"
                          value={loginIdentifier}
                          onChange={(e) => setLoginIdentifier(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'name@example.com أو 09X-XXX-XXXX'
                              : 'name@example.com or 09X-XXX-XXXX'
                          }
                          className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="login-password"
                          className="text-xs font-semibold text-ink-primary"
                        >
                          {lang === 'ar' ? 'كلمة المرور' : 'Password'}
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-accent-text hover:underline whitespace-nowrap cursor-pointer"
                        >
                          {lang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                        </button>
                      </div>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="login-password"
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full h-11 ps-9 pe-10 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((v) => !v)}
                          aria-label={
                            showLoginPassword
                              ? lang === 'ar'
                                ? 'إخفاء كلمة المرور'
                                : 'Hide password'
                              : lang === 'ar'
                              ? 'إظهار كلمة المرور'
                              : 'Show password'
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink-primary cursor-pointer"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      {submitting
                        ? lang === 'ar'
                          ? 'جاري تسجيل الدخول...'
                          : 'Logging in...'
                        : lang === 'ar'
                        ? 'تسجيل الدخول'
                        : 'Log In'}
                    </button>
                  </form>
                )}

                {/* SIGN UP FORM */}
                {mode === 'signup' && (
                  <form onSubmit={handleSignUpSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="signup-fullname"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                      </label>
                      <div className="relative">
                        <User
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="signup-fullname"
                          type="text"
                          required
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={
                            lang === 'ar' ? 'أدخل اسمك الكامل' : 'Enter your full name'
                          }
                          className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="signup-email"
                          className="block text-xs font-semibold text-ink-primary mb-1.5"
                        >
                          {lang === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                        </label>
                        <div className="relative">
                          <Mail
                            className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={signupEmail}
                            onChange={(e) => setSignupEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="signup-phone"
                          className="block text-xs font-semibold text-ink-primary mb-1.5"
                        >
                          {lang === 'ar' ? 'رقم الهاتف' : 'Phone Number'}
                        </label>
                        <div className="relative">
                          <Phone
                            className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={signupPhone}
                            onChange={(e) => setSignupPhone(e.target.value)}
                            placeholder="09X-XXX-XXXX"
                            className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm font-mono-tech text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-password"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="signup-password"
                          type={showSignupPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? '8 أحرف على الأقل'
                              : 'Minimum 8 characters'
                          }
                          className="w-full h-11 ps-9 pe-10 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSignupPassword((v) => !v)}
                          aria-label={
                            showSignupPassword
                              ? lang === 'ar'
                                ? 'إخفاء كلمة المرور'
                                : 'Hide password'
                              : lang === 'ar'
                              ? 'إظهار كلمة المرور'
                              : 'Show password'
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink-primary cursor-pointer"
                        >
                          {showSignupPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {strength.score > 0 && (
                        <div className="mt-2 space-y-1">
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((level) => (
                              <span
                                key={level}
                                className={`h-1 rounded-full transition-colors ${
                                  level <= strength.score
                                    ? strength.score <= 1
                                      ? 'bg-red-500'
                                      : strength.score === 2
                                      ? 'bg-amber-500'
                                      : 'bg-accent'
                                    : 'bg-hairline'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-[11px] text-ink-secondary">
                            {lang === 'ar' ? strength.labelAr : strength.labelEn}
                          </p>
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="signup-confirm-password"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar'
                          ? 'تأكيد كلمة المرور'
                          : 'Password Verification'}
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="signup-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'أعد إدخال كلمة المرور'
                              : 'Re-enter your password'
                          }
                          className={`w-full h-11 ps-9 pe-10 rounded-md bg-subtle border text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none ${
                            passwordsMismatch
                              ? 'border-red-500 focus:border-red-500'
                              : 'border-hairline focus:border-accent'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          aria-label={
                            showConfirmPassword
                              ? lang === 'ar'
                                ? 'إخفاء تأكيد كلمة المرور'
                                : 'Hide confirm password'
                              : lang === 'ar'
                              ? 'إظهار تأكيد كلمة المرور'
                              : 'Show confirm password'
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink-primary cursor-pointer"
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {passwordsMatch && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {lang === 'ar'
                              ? 'كلمتا المرور متطابقتان'
                              : 'Passwords match'}
                          </span>
                        </p>
                      )}
                      {passwordsMismatch && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {lang === 'ar'
                              ? 'كلمتا المرور غير متطابقتين'
                              : 'Passwords do not match'}
                          </span>
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      {submitting
                        ? lang === 'ar'
                          ? 'جاري إنشاء الحساب...'
                          : 'Creating account...'
                        : lang === 'ar'
                        ? 'إنشاء الحساب والدخول للمتجر'
                        : 'Create Account'}
                    </button>
                  </form>
                )}

                {/* FORGOT PASSWORD 2-STEP FLOW */}
                {mode === 'forgot' && forgotStep === 'request' && (
                  <form onSubmit={handleForgotRequest} className="space-y-4">
                    <div>
                      <label
                        htmlFor="forgot-identifier"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar'
                          ? 'البريد الإلكتروني أو رقم الهاتف'
                          : 'Email Address or Phone Number'}
                      </label>
                      <div className="relative">
                        <Mail
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="forgot-identifier"
                          type="text"
                          required
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'name@example.com أو 09X-XXX-XXXX'
                              : 'name@example.com or 09X-XXX-XXXX'
                          }
                          className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      {submitting
                        ? lang === 'ar'
                          ? 'جاري الإرسال...'
                          : 'Sending code...'
                        : lang === 'ar'
                        ? 'إرسال رمز التحقق'
                        : 'Send Verification Code'}
                    </button>
                  </form>
                )}

                {mode === 'forgot' && forgotStep === 'verify' && (
                  <form onSubmit={handleResetConfirm} className="space-y-4">
                    <div>
                      <label
                        htmlFor="reset-code"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar'
                          ? 'رمز التحقق (6 أرقام)'
                          : '6-Digit Verification Code'}
                      </label>
                      <div className="relative">
                        <KeyRound
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="reset-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={resetCode}
                          onChange={(e) =>
                            setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="000000"
                          className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm font-mono-tech tracking-widest text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reset-new-password"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="reset-new-password"
                          type={showResetPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? '8 أحرف على الأقل'
                              : 'Minimum 8 characters'
                          }
                          className="w-full h-11 ps-9 pe-10 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetPassword((v) => !v)}
                          aria-label={
                            showResetPassword ? 'Hide password' : 'Show password'
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink-primary cursor-pointer"
                        >
                          {showResetPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reset-confirm-password"
                        className="block text-xs font-semibold text-ink-primary mb-1.5"
                      >
                        {lang === 'ar'
                          ? 'تأكيد كلمة المرور الجديدة'
                          : 'Confirm New Password'}
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-secondary/70 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="reset-confirm-password"
                          type={showResetPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'أعد إدخال كلمة المرور الجديدة'
                              : 'Re-enter new password'
                          }
                          className="w-full h-11 ps-9 pe-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 h-11 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                      >
                        {submitting
                          ? lang === 'ar'
                            ? 'جاري التحديث...'
                            : 'Updating...'
                          : lang === 'ar'
                          ? 'تحديث كلمة المرور'
                          : 'Update Password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setForgotStep('request');
                        }}
                        className="h-11 px-4 rounded-md border border-hairline text-xs font-semibold text-ink-secondary hover:text-ink-primary hover:bg-subtle transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {lang === 'ar' ? 'إعادة الإرسال' : 'Resend'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Google Sign-In Section (shown on Log In and Sign Up) */}
                {mode !== 'forgot' && (
                  <div className="space-y-4">
                    <div className="relative flex items-center">
                      <div className="flex-1 border-t border-hairline" />
                      <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                        {lang === 'ar' ? 'أو المتابعة عبر' : 'Or continue with'}
                      </span>
                      <div className="flex-1 border-t border-hairline" />
                    </div>

                    {googleConfig.configured && gisReady ? (
                      <div
                        ref={googleBtnHostRef}
                        className="w-full flex justify-center min-h-[44px]"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleFallbackGoogleClick}
                        className="w-full h-11 px-4 rounded-md border border-hairline bg-subtle hover:border-accent text-ink-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <GoogleMark />
                        <span>
                          {mode === 'signup'
                            ? lang === 'ar'
                              ? 'التسجيل باستخدام Google'
                              : 'Sign up with Google'
                            : lang === 'ar'
                            ? 'تسجيل الدخول باستخدام Google'
                            : 'Continue with Google'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Subtle Secondary Action: Return to Store / Guest Browsing */}
              <div className="mt-4 flex items-center justify-center">
                <button
                  type="button"
                  onClick={continueAsGuest}
                  className="text-xs font-semibold text-ink-secondary hover:text-ink-primary underline-offset-4 hover:underline transition-colors py-2 cursor-pointer"
                >
                  {authRedirectPage === 'checkout'
                    ? lang === 'ar'
                      ? 'العودة إلى المتجر'
                      : 'Return to store'
                    : lang === 'ar'
                    ? 'متابعة التصفح كزائر بدون حساب'
                    : 'Continue browsing as guest'}
                </button>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
