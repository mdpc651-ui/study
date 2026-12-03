import type { Language } from '../types/auth';

export interface TranslationDict {
  loginTitle: string;
  loginSubtitle1: string;
  loginSubtitle2: string;
  phoneTab: string;
  emailTab: string;
  phoneLabel: string;
  phonePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  rememberPassword: string;
  forgotPassword: string;
  loginBtn: string;
  registerBtn: string;
  registerPhoneHeader: string;
  setPasswordLabel: string;
  setPasswordPlaceholder: string;
  confirmPasswordLabel: string;
  confirmPasswordPlaceholder: string;
  inviteCodeLabel: string;
  inviteCodePlaceholder: string;
  privacyPrefix: string;
  privacyLink: string;
  haveAccount: string;
  loginLink: string;
  loggingIn: string;
  registering: string;
  dashboardWelcome: string;
  memberId: string;
  registeredPhone: string;
  linkedEmail: string;
  notLinked: string;
  personalInviteCode: string;
  copyCode: string;
  copied: string;
  bindEmailTitle: string;
  bindEmailDesc: string;
  bindEmailBtn: string;
  changePasswordTitle: string;
  currentPassword: string;
  newPassword: string;
  updatePasswordBtn: string;
  logoutBtn: string;
  privacyModalTitle: string;
  close: string;
  forgotModalTitle: string;
  forgotModalDesc: string;
  resetPasswordBtn: string;
  customerServiceNote: string;
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  en: {
    loginTitle: 'Log in',
    loginSubtitle1: 'Please log in with your phone number or email',
    loginSubtitle2: 'If you forget your password, please contact customer service',
    phoneTab: 'Phone Number',
    emailTab: 'Email',
    phoneLabel: 'Phone number',
    phonePlaceholder: 'Please enter the phone number',
    emailLabel: 'Email',
    emailPlaceholder: 'Please enter your email',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Password',
    rememberPassword: 'Remember password',
    forgotPassword: 'Forgot password?',
    loginBtn: 'Log in',
    registerBtn: 'Register',
    registerPhoneHeader: 'Register your phone',
    setPasswordLabel: 'Set password',
    setPasswordPlaceholder: 'Set password',
    confirmPasswordLabel: 'Confirm password',
    confirmPasswordPlaceholder: 'Confirm password',
    inviteCodeLabel: 'Invite code',
    inviteCodePlaceholder: 'Enter invite code',
    privacyPrefix: 'I have read and agree',
    privacyLink: '【Privacy Agreement】',
    haveAccount: 'I have an account',
    loginLink: 'Login',
    loggingIn: 'Logging in...',
    registering: 'Registering...',
    dashboardWelcome: 'Member Account',
    memberId: 'Member UID',
    registeredPhone: 'Phone Number',
    linkedEmail: 'Linked Email',
    notLinked: 'Not linked yet',
    personalInviteCode: 'Your Invite Code',
    copyCode: 'Copy',
    copied: 'Copied',
    bindEmailTitle: 'Link Email for Email Login',
    bindEmailDesc: 'Add an email address to sign in using either Phone Number or Email.',
    bindEmailBtn: 'Link Email',
    changePasswordTitle: 'Security Password',
    currentPassword: 'Current password',
    newPassword: 'New password (min 6 chars)',
    updatePasswordBtn: 'Update Password',
    logoutBtn: 'Log out',
    privacyModalTitle: 'ZYRO BET Privacy Agreement',
    close: 'Close',
    forgotModalTitle: 'Reset Password',
    forgotModalDesc: 'Verify your registered phone number and invite code, or reach out to 24/7 Customer Service.',
    resetPasswordBtn: 'Reset Password',
    customerServiceNote: 'Need help? Contact ZYRO BET Support: support@zyrobet.example',
  },
  bn: {
    loginTitle: 'লগইন',
    loginSubtitle1: 'আপনার ফোন নম্বর অথবা ইমেইল দিয়ে লগইন করুন',
    loginSubtitle2: 'পাসওয়ার্ড ভুলে গেলে অনুগ্রহ করে কাস্টমার সার্ভিসে যোগাযোগ করুন',
    phoneTab: 'ফোন নম্বর',
    emailTab: 'ইমেইল',
    phoneLabel: 'ফোন নম্বর',
    phonePlaceholder: 'ফোন নম্বর লিখুন',
    emailLabel: 'ইমেইল',
    emailPlaceholder: 'আপনার ইমেইল লিখুন',
    passwordLabel: 'পাসওয়ার্ড',
    passwordPlaceholder: 'পাসওয়ার্ড',
    rememberPassword: 'পাসওয়ার্ড মনে রাখুন',
    forgotPassword: 'পাসওয়ার্ড ভুলে গেছেন?',
    loginBtn: 'লগইন',
    registerBtn: 'রেজিস্টার',
    registerPhoneHeader: 'ফোন নম্বর দিয়ে রেজিস্টার করুন',
    setPasswordLabel: 'পাসওয়ার্ড সেট করুন',
    setPasswordPlaceholder: 'পাসওয়ার্ড সেট করুন',
    confirmPasswordLabel: 'পাসওয়ার্ড নিশ্চিত করুন',
    confirmPasswordPlaceholder: 'আবার পাসওয়ার্ড দিন',
    inviteCodeLabel: 'ইনভাইট কোড',
    inviteCodePlaceholder: 'ইনভাইট কোড লিখুন',
    privacyPrefix: 'আমি পড়েছি এবং সম্মত আছি',
    privacyLink: '【প্রাইভেসি এগ্রিমেন্ট】',
    haveAccount: 'আমার অ্যাকাউন্ট আছে',
    loginLink: 'লগইন',
    loggingIn: 'লগইন হচ্ছে...',
    registering: 'রেজিস্ট্রেশন হচ্ছে...',
    dashboardWelcome: 'মেম্বার অ্যাকাউন্ট',
    memberId: 'মেম্বার UID',
    registeredPhone: 'ফোন নম্বর',
    linkedEmail: 'যুক্ত ইমেইল',
    notLinked: 'এখনো যুক্ত করা হয়নি',
    personalInviteCode: 'আপনার ইনভাইট কোড',
    copyCode: 'কপি',
    copied: 'কপি হয়েছে',
    bindEmailTitle: 'ইমেইল লগইনের জন্য ইমেইল যুক্ত করুন',
    bindEmailDesc: 'ফোন নম্বরের পাশাপাশি ইমেইল দিয়েও লগইন করতে আপনার ইমেইল যুক্ত করুন।',
    bindEmailBtn: 'ইমেইল যুক্ত করুন',
    changePasswordTitle: 'সিকিউরিটি পাসওয়ার্ড',
    currentPassword: 'বর্তমান পাসওয়ার্ড',
    newPassword: 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)',
    updatePasswordBtn: 'পাসওয়ার্ড আপডেট',
    logoutBtn: 'লগ আউট',
    privacyModalTitle: 'ZYRO BET প্রাইভেসি এগ্রিমেন্ট',
    close: 'বন্ধ করুন',
    forgotModalTitle: 'পাসওয়ার্ড রিসেট',
    forgotModalDesc: 'আপনার রেজিস্টার্ড ফোন নম্বর ও ইনভাইট কোড যাচাই করুন অথবা কাস্টমার সার্ভিসে যোগাযোগ করুন।',
    resetPasswordBtn: 'পাসওয়ার্ড রিসেট করুন',
    customerServiceNote: 'সাহায্য প্রয়োজন? ZYRO BET সাপোর্ট: support@zyrobet.example',
  },
};
