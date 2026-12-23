import { useState, type FormEvent } from "react";
import { defaultUrl, type Settings } from "../settings";
import { Sheet } from "./ui";

interface Props {
  current: Settings | null;
  onSave: (settings: Settings) => void;
  onUseDemo: () => void;
  onClose: () => void;
}

export function SettingsSheet({ current, onSave, onUseDemo, onClose }: Props) {
  const [url, setUrl] = useState(current?.url ?? defaultUrl());
  const [token, setToken] = useState(current?.token ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (url.trim() && token.trim()) onSave({ url: url.trim(), token: token.trim() });
  };

  return (
    <Sheet
      title="Conexión"
      onClose={onClose}
      left={
        <button type="button" className="nav-btn" onClick={onClose}>
          Cancelar
        </button>
      }
    >
      <form className="form" onSubmit={submit}>
        <div className="list glass">
          <label className="field">
            <span>URL de Home Assistant</span>
            <input
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              placeholder="http://casa.local:8123"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Token de acceso de larga duración</span>
            <input
              type="password"
              autoComplete="off"
              placeholder="eyJhbGciOi…"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
            />
          </label>
        </div>

        <p className="hint">
          En Home Assistant: tu perfil → <b>Seguridad</b> → <b>Tokens de acceso de larga duración</b> → Crear token. El
          token se guarda solo en este dispositivo.
        </p>

        <button type="submit" className="btn btn--primary">
          Guardar y conectar
        </button>
        <button type="button" className="btn" onClick={onUseDemo}>
          Usar modo demo
        </button>
      </form>
    </Sheet>
  );
}
