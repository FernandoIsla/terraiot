import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AuthSession } from '../types/habitat';
import { iniciarSesionSegura, registrarNuevoDueno } from '../services/securityService';
import { AppPalette, FONTS } from '../theme/colors';

interface Props {
  palette: AppPalette;
  onToggleTheme: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

const webInputReset =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as Record<string, unknown>) : {};

export function LoginScreen({ palette, onToggleTheme, onAuthenticated }: Props) {
  const [isRegister, setIsRegister] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('dueno@terraalert.cl');
  const [password, setPassword] = useState('Mascota2026!');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = isRegister
        ? await registrarNuevoDueno(ownerName, email, password)
        : await iniciarSesionSegura(email, password);

      if (!res.ok || !res.session) {
        setErrorMsg(res.error || 'No se pudo iniciar sesión.');
      } else {
        onAuthenticated(res.session);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          <View style={styles.topBar}>
            <Text style={[styles.brand, { color: palette.text }]}>TerraAlert</Text>
            <Pressable
              style={[styles.themeCircle, { backgroundColor: palette.surface }]}
              onPress={onToggleTheme}
            >
              <Feather
                name={palette.isDark ? 'sun' : 'moon'}
                size={18}
                color={palette.textSec}
              />
            </Pressable>
          </View>

          <View style={styles.heroText}>
            <Text style={[styles.title, { color: palette.text }]}>
              {isRegister ? 'Crea tu cuenta' : 'Tu hábitat al día'}
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSec }]}>
              Revisa la temperatura de tu mascota y recibe avisos si algo sale de rango.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: palette.surface }]}>
            {isRegister && (
              <View style={styles.fieldWrap}>
                <Text style={[styles.label, { color: palette.textSec }]}>Nombre</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: palette.surfaceHigh, color: palette.text },
                    webInputReset,
                  ]}
                  placeholder="Tu nombre"
                  placeholderTextColor={palette.textMuted}
                  value={ownerName}
                  onChangeText={setOwnerName}
                />
              </View>
            )}

            <View style={styles.fieldWrap}>
              <Text style={[styles.label, { color: palette.textSec }]}>Correo</Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: palette.surfaceHigh, color: palette.text },
                  webInputReset,
                ]}
                placeholder="correo@ejemplo.cl"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            </View>

            <View style={[styles.fieldWrap, { marginBottom: 4 }]}>
              <Text style={[styles.label, { color: palette.textSec }]}>Contraseña</Text>
              <View style={[styles.passBox, { backgroundColor: palette.surfaceHigh }]}>
                <TextInput
                  style={[styles.passInput, { color: palette.text }, webInputReset]}
                  placeholder="Contraseña"
                  placeholderTextColor={palette.textMuted}
                  secureTextEntry={!showPass}
                  value={password}
                  onChangeText={setPassword}
                />
                <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10}>
                  <Feather
                    name={showPass ? 'eye-off' : 'eye'}
                    size={17}
                    color={palette.textSec}
                  />
                </Pressable>
              </View>
            </View>

            {errorMsg && (
              <Text style={[styles.errorText, { color: palette.heat }]}>{errorMsg}</Text>
            )}

            <Pressable
              style={[styles.pillBtn, { backgroundColor: palette.pillPrimaryBg }]}
              onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color={palette.pillPrimaryText} />
              ) : (
                <Text style={[styles.pillBtnText, { color: palette.pillPrimaryText }]}>
                  {isRegister ? 'Crear cuenta' : 'Entrar'}
                </Text>
              )}
            </Pressable>
          </View>

          <View style={styles.linksRow}>
            <Pressable
              onPress={() => {
                setIsRegister((v) => !v);
                setErrorMsg(null);
              }}
            >
              <Text style={[styles.link, { color: palette.textSec }]}>
                {isRegister ? 'Ya tengo cuenta' : 'Crear una cuenta'}
              </Text>
            </Pressable>

            {!isRegister && (
              <Pressable
                onPress={() => {
                  setEmail('dueno@terraalert.cl');
                  setPassword('Mascota2026!');
                  setErrorMsg(null);
                }}
              >
                <Text style={[styles.link, { color: palette.textMuted }]}>
                  Usar cuenta demo
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  column: {
    width: '100%',
    maxWidth: 410,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  brand: {
    fontFamily: FONTS.semibold,
    fontSize: 20,
  },
  themeCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    marginBottom: 24,
  },
  title: {
    fontFamily: FONTS.semibold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
  card: {
    borderRadius: 28,
    padding: 22,
  },
  fieldWrap: {
    marginBottom: 16,
  },
  label: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    marginBottom: 7,
    marginLeft: 4,
  },
  input: {
    fontFamily: FONTS.regular,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
  },
  passBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 16,
  },
  passInput: {
    fontFamily: FONTS.regular,
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    marginTop: 10,
    marginLeft: 4,
  },
  pillBtn: {
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  pillBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
  },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingHorizontal: 8,
  },
  link: {
    fontFamily: FONTS.medium,
    fontSize: 14,
  },
});
