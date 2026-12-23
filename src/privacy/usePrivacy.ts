import { useCallback, useEffect, useRef, useState } from "react";
import { privacyApi } from "./api";
import {
  clearConsent,
  clearDeviceData,
  clearPrefs,
  loadConsent,
  loadPrefs,
  POLICY_VERSION,
  saveConsent,
  savePrefs,
  subjectId,
  type Choices,
  type ConsentMethod,
  type Prefs,
  type StoredConsent,
} from "./consent";

export function usePrivacy() {
  const [consent, setConsent] = useState<StoredConsent | null>(() => loadConsent());
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const subject = useRef(subjectId()).current;
  const consentRef = useRef(consent);
  consentRef.current = consent;

  /** Registra la decisión en el servidor; si no hay conexión queda pendiente y se reintenta al abrir la app. */
  const sync = useCallback(
    async (c: StoredConsent) => {
      try {
        await privacyApi.postConsent(subject, c.version, c.choices, c.method);
        const synced = { ...c, synced: true };
        saveConsent(synced);
        setConsent((current) => (current?.decidedAt === c.decidedAt ? synced : current));
        setServerOnline(true);
      } catch {
        setServerOnline(false);
      }
    },
    [subject],
  );

  const checkServer = useCallback(() => {
    privacyApi
      .health()
      .then(() => {
        setServerOnline(true);
        const c = consentRef.current;
        if (c && !c.synced) void sync(c);
      })
      .catch(() => setServerOnline(false));
  }, [sync]);

  useEffect(checkServer, [checkServer]);

  const decide = useCallback(
    (choices: Choices, method: ConsentMethod) => {
      const next: StoredConsent = { version: POLICY_VERSION, choices, method, decidedAt: new Date().toISOString(), synced: false };
      saveConsent(next);
      setConsent(next);
      if (!choices.preferences) clearPrefs();
      void sync(next);
    },
    [sync],
  );

  /** Envía un evento de uso anónimo, solo si se aceptó "Análisis". Nunca bloquea ni muestra errores. */
  const track = useCallback(
    (name: string) => {
      if (!consentRef.current?.choices.analytics) return;
      privacyApi.postEvent(subject, name).catch(() => {
        /* sin conexión: el evento se pierde, no se reintenta */
      });
    },
    [subject],
  );

  const prefsAllowed = Boolean(consent?.choices.preferences);
  const rememberPrefs = useCallback(
    (prefs: Prefs) => {
      if (consentRef.current?.choices.preferences) savePrefs({ ...loadPrefs(), ...prefs });
    },
    [],
  );

  const exportData = useCallback(() => privacyApi.exportData(subject), [subject]);

  /** Supresión: borra los datos del servidor y la decisión local (la app volverá a preguntar). */
  const deleteServerData = useCallback(async () => {
    const result = await privacyApi.deleteData(subject);
    clearConsent();
    clearPrefs();
    setConsent(null);
    return result.deleted;
  }, [subject]);

  const clearDevice = useCallback(() => {
    clearDeviceData();
    location.reload();
  }, []);

  return {
    consent,
    needsDecision: consent === null,
    subject,
    serverOnline,
    checkServer,
    decide,
    withdraw: () => decide({ preferences: false, analytics: false }, "withdraw"),
    track,
    prefsAllowed,
    initialPrefs: prefsAllowed ? loadPrefs() : {},
    rememberPrefs,
    exportData,
    deleteServerData,
    clearDevice,
  };
}

export type PrivacyApi = ReturnType<typeof usePrivacy>;
