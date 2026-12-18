import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  RECOVERY_CODE_MAX_LENGTH,
  RECOVERY_CODE_MIN_LENGTH,
  requestPasswordResetCode,
  setNewPassword,
  verifyPasswordResetCode,
} from '../../src/auth/passwordRecovery';
import { AppScreen } from '../../src/components';
import { Button, LinkText } from '../../src/components/atoms';
import {
  CodeInput,
  FormGroup,
  FormHeaderRow,
  FormHint,
  FormInput,
  FormLabel,
} from '../../src/components/forms';
import { createStyles } from '../../src/theme';

type Step = 'email' | 'code';

/**
 * Recuperar contraseña en dos pasos: el correo recibe un código y aquí se canjea junto con la
 * contraseña nueva. Al terminar queda la sesión iniciada y el splash enruta como en el login.
 */
export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // El código es de un solo uso: si ya se canjeó y falla el cambio, solo se reintenta el cambio.
  const [codeVerified, setCodeVerified] = useState(false);
  // false = el usuario ya trae un código de soporte (sin correo enviado).
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const styles = useStyles();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la recuperación.');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (resend: boolean) =>
    run(async () => {
      await requestPasswordResetCode(email);
      setStep('code');
      setCode('');
      setCodeVerified(false);
      setCodeSent(true);
      if (resend) setNotice('Te enviamos un código nuevo.');
    });

  const changePassword = () =>
    run(async () => {
      if (password !== confirmPassword) {
        throw new Error('Las contraseñas no coinciden.');
      }
      if (!codeVerified) {
        await verifyPasswordResetCode(email, code);
        setCodeVerified(true);
      }
      await setNewPassword(password);
      router.replace('/');
    });

  const goToExistingCode = () => {
    if (!email.includes('@')) {
      setError('Escribe primero el correo de tu cuenta.');
      return;
    }
    setStep('code');
    setCode('');
    setCodeVerified(false);
    setCodeSent(false);
    setError(null);
    setNotice(null);
  };

  const backToEmail = () => {
    setStep('email');
    setError(null);
    setNotice(null);
  };

  return (
    <AppScreen header={false}>
      <FormHeaderRow title="Recuperar contraseña" onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step === 'email' ? (
          <>
            <Text style={styles.intro}>
              Escribe el correo de tu cuenta y te enviaremos un código para crear una contraseña
              nueva.
            </Text>

            <FormGroup>
              <FormLabel label="Email" />
              <FormInput
                value={email}
                onChangeText={setEmail}
                placeholder="tu@correo.com"
                keyboardType="email-address"
              />
            </FormGroup>

            {error ? <FormHint text={error} variant="error" /> : null}

            <Button
              variant="primary"
              label={busy ? 'Enviando…' : 'Enviar código'}
              onPress={() => void sendCode(false)}
              disabled={busy || email.trim().length === 0}
            />

            <View style={styles.links}>
              <LinkText label="Ya tengo un código" onPress={goToExistingCode} />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.intro}>
              {codeSent
                ? `Si ${email.trim().toLowerCase()} tiene una cuenta, te llegará un código. Revisa también la carpeta de spam.`
                : `Escribe el código que te dio soporte para ${email.trim().toLowerCase()} y tu contraseña nueva.`}
            </Text>

            {codeVerified ? null : (
              <FormGroup>
                <FormLabel label="Código" required />
                <CodeInput
                  value={code}
                  onChange={setCode}
                  maxLength={RECOVERY_CODE_MAX_LENGTH}
                  fullLength={RECOVERY_CODE_MIN_LENGTH}
                  accessibilityLabel="Código de recuperación"
                />
              </FormGroup>
            )}

            <FormGroup>
              <FormLabel label="Contraseña nueva" required />
              <FormInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                secureTextEntry
              />
            </FormGroup>

            <FormGroup>
              <FormLabel label="Confirmar contraseña" required />
              <FormInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Repite tu contraseña"
                secureTextEntry
              />
            </FormGroup>

            {error ? <FormHint text={error} variant="error" /> : null}
            {notice ? <FormHint text={notice} /> : null}

            <Button
              variant="primary"
              label={busy ? 'Guardando…' : 'Cambiar contraseña'}
              onPress={() => void changePassword()}
              disabled={
                busy ||
                password.length === 0 ||
                (!codeVerified && code.length < RECOVERY_CODE_MIN_LENGTH)
              }
            />

            {codeVerified ? null : (
              <View style={styles.links}>
                <LinkText
                  label={codeSent ? 'Reenviar código' : 'Enviarme el código por correo'}
                  onPress={() => void sendCode(codeSent)}
                />
                <LinkText label="Usar otro correo" onPress={backToEmail} />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: {
    gap: t.spacing.lg,
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.xl,
  },
  intro: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textSecondary,
  },
  links: {
    alignItems: 'center',
    gap: t.spacing.md,
  },
}));
