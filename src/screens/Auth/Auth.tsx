import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { X } from '../../theme/icons';
import Tabs from '../../components/atoms/Tabs/Tabs';
import Checkbox from '../../components/atoms/Checkbox/Checkbox';
import Field from '../../components/atoms/Field/Field';
import { authErrorMessage, loginUser, loginWithGoogle, registerUser, resetPassword } from '../../services/authService';
import { breakpoints, colors, fonts, radius, shadows, type } from '../../theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_FORM = { email: '', password: '', fullName: '', confirmPassword: '', rememberMe: false, agreeTerms: false };
type Form = typeof EMPTY_FORM;
type Message = { type: '' | 'error'; text: string };

const showTerms = () =>
  Platform.OS === 'web'
    ? (globalThis as { alert?: (m: string) => void }).alert?.('Terms & Conditions') // RN-web Alert is a no-op
    : Alert.alert('Terms & Conditions');

// Google's multicolour "G", as its sign-in branding asks
const GoogleLogo = () => (
  <Svg width={18} height={18} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </Svg>
);

function Auth({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message>({ type: '', text: '' });
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const { width } = useWindowDimensions();
  const twoCols = width >= 600 && !isLogin;
  const sheet = width < breakpoints.tablet; // phones: slide-up sheet, wider screens: centred card
  const { bottom } = useSafeAreaInsets();
  const google = Platform.OS === 'web'; // see loginWithGoogle: native needs a Google SDK first

  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => setForm((p) => ({ ...p, [key]: value }));
  const fail = (text: string) => setMessage({ type: 'error', text });

  // Runs a Firebase sign-in and closes on success. The user lands in the store through the auth listener
  // (services/authService), not from here. signIn starts synchronously, so the Google popup isn't blocked.
  const run = async (signIn: () => Promise<unknown>) => {
    setLoading(true);
    setMessage({ type: '', text: '' });
    try {
      await signIn();
      setForm(EMPTY_FORM);
      onClose?.();
    } catch (e) {
      fail(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // HTML "required" / type="email" don't exist in RN, so validate here
  const submit = () => {
    const email = form.email.trim();
    if (!EMAIL.test(email)) return fail('Please enter a valid email address.');
    if (!form.password) return fail('Please enter your password.');
    if (!isLogin && form.password !== form.confirmPassword) return fail('Passwords do not match.');
    if (!isLogin && !form.agreeTerms) return fail('You must agree to the Terms & Conditions.');
    return run(() => (isLogin ? loginUser(email, form.password) : registerUser(form.fullName.trim(), email, form.password)));
  };

  // the same reply whether or not the email has an account, so the form can't be used to find accounts
  const forgotPassword = async () => {
    const email = form.email.trim();
    if (!EMAIL.test(email)) return fail('Enter your email address above, then tap “Forgot password?”.');
    setMessage({ type: '', text: '' });
    try {
      await resetPassword(email);
      setMessage({ type: '', text: `If ${email} has an account, a link to set a new password is on its way. Check your inbox.` });
    } catch (e) {
      fail(authErrorMessage(e));
    }
  };

  const emailField = (
    <Field
      label="Email Address"
      placeholder="you@example.com"
      keyboardType="email-address"
      autoComplete="email"
      value={form.email}
      onChangeText={set('email')}
    />
  );

  return (
    <Modal transparent statusBarTranslucent visible={open} animationType={sheet ? 'slide' : 'fade'} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, sheet ? styles.backdropSheet : styles.backdropCentre]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sign in" />
        <View style={[styles.card, sheet ? styles.cardSheet : [styles.cardCentre, !isLogin && styles.cardWide]]}>
          <ScrollView contentContainerStyle={[styles.cardContent, sheet && { paddingBottom: 24 + bottom }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close} hitSlop={8}>
              <X size={16} color={colors.textMuted} strokeWidth={2.5} />
            </Pressable>

            <View style={[styles.logo, !isLogin && styles.logoCompact]}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.brand, !isLogin && styles.brandCompact]}>
                PresentBox
              </Text>
              <Text style={[styles.title, !isLogin && styles.titleCompact]}>Unlock the full experience</Text>
              <Text style={[styles.intro, !isLogin && styles.introCompact]}>
                {isLogin ? 'Access your personalized well-being journey.' : 'Creating an account is free and gives you full access.'}
              </Text>
            </View>

            {google && (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: loading }}
                  disabled={loading}
                  onPress={() => run(loginWithGoogle)}
                  style={({ pressed }) => [styles.google, (pressed || loading) && styles.submitDim]}
                >
                  <GoogleLogo />
                  <Text style={styles.googleText}>Continue with Google</Text>
                </Pressable>
                <View style={styles.or}>
                  <View style={styles.orLine} />
                  <Text style={styles.orText}>or</Text>
                  <View style={styles.orLine} />
                </View>
              </>
            )}

            <Tabs
              variant="segmented"
              style={styles.tabs}
              tabs={[{ value: 'login', label: 'Sign In' }, { value: 'signup', label: 'Sign Up' }]}
              value={isLogin ? 'login' : 'signup'}
              onChange={(tab) => {
                setIsLogin(tab === 'login');
                setMessage({ type: '', text: '' });
              }}
            />

            {!!message.text && (
              <View style={styles.message}>
                <Text style={styles.messageText}>{message.text}</Text>
              </View>
            )}

            <View style={styles.form}>
              {isLogin ? (
                emailField
              ) : (
                <View style={[styles.row, twoCols && styles.rowTwo]}>
                  <View style={twoCols && styles.flex}>
                    <Field label="Full Name" placeholder="John Doe" autoCapitalize="words" value={form.fullName} onChangeText={set('fullName')} />
                  </View>
                  <View style={twoCols && styles.flex}>{emailField}</View>
                </View>
              )}

              <View style={[styles.row, twoCols && styles.rowTwo]}>
                <View style={twoCols && styles.flex}>
                  <Field label="Password" placeholder="••••••••" secure value={form.password} onChangeText={set('password')} />
                </View>
                {!isLogin && (
                  <View style={twoCols && styles.flex}>
                    <Field label="Confirm Password" placeholder="••••••••" secure value={form.confirmPassword} onChangeText={set('confirmPassword')} />
                  </View>
                )}
              </View>

              {isLogin ? (
                <View style={styles.loginRow}>
                  <Checkbox label="Remember me" checked={form.rememberMe} onChange={set('rememberMe')} />
                  <Text accessibilityRole="link" style={styles.forgot} onPress={forgotPassword}>
                    Forgot password?
                  </Text>
                </View>
              ) : (
                <Checkbox
                  checked={form.agreeTerms}
                  onChange={set('agreeTerms')}
                  label={
                    <Text style={styles.termsText}>
                      I agree to the{' '}
                      <Text accessibilityRole="link" style={styles.termsLink} onPress={showTerms}>
                        Terms & Conditions
                      </Text>
                    </Text>
                  }
                />
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: loading }}
                disabled={loading}
                onPress={submit}
                style={({ pressed }) => [styles.submit, (pressed || loading) && styles.submitDim]}
              >
                <Text style={styles.submitText}>{loading ? 'Processing...' : isLogin ? 'Sign In' : 'Create Account'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  backdropSheet: { justifyContent: 'flex-end' },
  backdropCentre: { alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', backgroundColor: colors.white, overflow: 'hidden' },
  cardSheet: { maxHeight: '94%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  cardCentre: { maxWidth: 480, maxHeight: '100%', borderRadius: radius.lg, boxShadow: shadows.modal },
  cardWide: { maxWidth: 640 },
  cardContent: { paddingTop: 32, paddingBottom: 28, paddingHorizontal: 24 },
  close: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  logo: { alignItems: 'center', gap: 8, marginBottom: 28 },
  logoCompact: { marginBottom: 20 },
  brand: { paddingHorizontal: 40, fontFamily: fonts.logo, fontSize: 14, color: colors.primary, letterSpacing: 1.5, marginBottom: 8 },
  brandCompact: { marginBottom: 4 },
  title: { ...type.title1, color: colors.text, textAlign: 'center' },
  titleCompact: { ...type.title2 },
  intro: { ...type.subhead, color: colors.textMuted, textAlign: 'center' },
  introCompact: {},
  google: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  googleText: { ...type.headline, color: colors.text },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 20 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.border },
  orText: { ...type.footnote, color: colors.textMuted },
  tabs: { marginBottom: 24 },
  message: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    marginBottom: 16,
    backgroundColor: colors.primaryTint,
    borderRadius: 12,
  },
  messageText: { flex: 1, ...type.footnote, fontFamily: fonts.medium, color: colors.primary },
  form: { gap: 16 },
  row: { gap: 16 },
  rowTwo: { flexDirection: 'row' },
  termsText: { ...type.subhead, color: colors.textMuted },
  termsLink: { color: colors.primary },
  loginRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  forgot: { ...type.subhead, fontFamily: fonts.medium, color: colors.primary },
  submit: {
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  submitDim: { opacity: 0.7 },
  submitText: { ...type.headline, color: colors.white },
});

export default Auth;
