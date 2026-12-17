import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  TotpMultiFactorGenerator,
  type TotpSecret,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  getMultiFactorResolver,
  multiFactor,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import QRCode from 'qrcode';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export type { MultiFactorError, MultiFactorInfo, MultiFactorResolver, TotpSecret };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionChecked = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testFirestoreConnection();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function registerWithEmailPassword(
  email: string,
  password: string,
  fullName: string,
) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: fullName });
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-blocking: verification reminder still appears in workspace
  }
  return cred.user;
}

export const loginWithEmailPassword = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const sendResetPasswordEmail = (email: string) =>
  sendPasswordResetEmail(auth, email);

export async function reauthenticateActiveUser(currentPassword?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No authenticated session found. Please sign in again.');
  }

  const hasPassword = user.providerData.some((p) => p.providerId === 'password');
  const hasGoogle = user.providerData.some((p) => p.providerId === 'google.com');

  if (hasPassword && user.email) {
    if (!currentPassword || !currentPassword.trim()) {
      throw new Error('Please enter your current password to verify your identity.');
    }
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  if (hasGoogle) {
    await reauthenticateWithPopup(user, googleAuthProvider);
    return;
  }

  throw new Error('Please sign out and sign back in to refresh your security session.');
}

export async function changeCurrentPassword(currentPassword: string, newPassword: string) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No email-authenticated user is signed in.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export function isMultiFactorAuthRequiredError(err: unknown): err is MultiFactorError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: unknown }).code === 'auth/multi-factor-auth-required',
  );
}

export function resolveMultiFactorError(err: MultiFactorError): MultiFactorResolver {
  return getMultiFactorResolver(auth, err);
}

export async function completeTotpMfaSignIn(
  resolver: MultiFactorResolver,
  verificationCode: string,
) {
  const cleanCode = verificationCode.replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Enter the 6-digit code from your authenticator app.');
  }
  const totpHint =
    resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID) ??
    resolver.hints[0];
  if (!totpHint) {
    throw new Error('No supported second factor is registered for this account.');
  }
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(totpHint.uid, cleanCode);
  return resolver.resolveSignIn(assertion);
}

export function getEnrolledMfaFactors(user = auth.currentUser): MultiFactorInfo[] {
  if (!user) return [];
  try {
    return multiFactor(user).enrolledFactors ?? [];
  } catch {
    return [];
  }
}

export async function beginTotpMfaEnrollment(): Promise<{
  secret: TotpSecret;
  secretKey: string;
  otpauthUrl: string;
  qrDataUrl: string;
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to enable Two-Step Verification.');
  }
  const session = await multiFactor(user).getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  const accountLabel = user.email || user.uid;
  const otpauthUrl = secret.generateQrCodeUrl(accountLabel, 'SkillMirror');
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    color: { dark: '#0f1b33', light: '#ffffff' },
  });
  return {
    secret,
    secretKey: secret.secretKey,
    otpauthUrl,
    qrDataUrl,
  };
}

export async function confirmTotpMfaEnrollment(
  secret: TotpSecret,
  verificationCode: string,
  displayName = 'Authenticator App',
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  const cleanCode = verificationCode.replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Please enter the valid 6-digit verification code from your authenticator app.');
  }
  const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, cleanCode);
  await multiFactor(user).enroll(assertion, displayName.trim() || 'Authenticator App');
  await user.reload();
}

export async function unenrollMfaFactor(factorUid: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  await multiFactor(user).unenroll(factorUid);
  await user.reload();
}

export function formatMfaError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/requires-recent-login' || msg.includes('requires-recent-login')) {
    return 'REAUTH_REQUIRED';
  }
  if (code === 'auth/unverified-email' || msg.includes('unverified-email')) {
    return 'Please verify your email address before enrolling in Two-Step Verification (TOTP).';
  }
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation' ||
    msg.includes('operation-not-allowed') ||
    msg.includes('admin-restricted-operation') ||
    msg.includes('MFA_ENROLL_NOT_ENABLED')
  ) {
    return 'Two-Step Verification (TOTP MFA) is not enabled in this Firebase project yet. Enable Multi-factor Authentication (TOTP) in Firebase Console -> Authentication -> Settings (requires Identity Platform) to enroll real authenticator apps.';
  }
  if (code === 'auth/invalid-verification-code' || msg.includes('invalid-verification-code')) {
    return 'That 6-digit authenticator code was incorrect or expired. Please check your app and try the latest code.';
  }
  if (code === 'auth/totp-challenge-timeout' || msg.includes('totp-challenge-timeout')) {
    return 'Setup session timed out. Please generate a fresh setup QR code and try again.';
  }
  if (code === 'auth/maximum-second-factor-count-exceeded') {
    return 'Maximum number of second factors is already enrolled for this account.';
  }
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'Current password is incorrect. Identity could not be re-verified.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Reauthentication popup was closed before completing verification.';
  }
  return msg || 'Security operation failed. Please try again.';
}

export async function deleteActiveFirebaseUser(): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No signed-in user found.');
  }
  await deleteUser(user);
}

export const logOutFirebase = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to access this feature.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
