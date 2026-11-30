import { Injectable, Optional } from '@nestjs/common';
import { AuthService } from './modules/auth/auth.service.js';

@Injectable()
export class AppService {
  constructor(@Optional() private readonly authService?: AuthService) {}

  getHomePage(): string {
    const serverAdminToken = this.authService?.getLastDevAdminToken() ?? '';

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>API de Recetas y Planificación</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #121212;
      color: #e5e7eb;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      background: #1e1e1e;
      border: 1px solid #2e2e2e;
      border-radius: 14px;
      max-width: 620px;
      width: 100%;
      padding: 32px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    }
    h1 { font-size: 1.6rem; margin-bottom: 8px; color: #ffffff; }
    .subtitle { color: #9ca3af; margin-bottom: 24px; font-size: 0.95rem; }
    .btn {
      display: inline-block;
      background: #49cc90;
      color: #0b1f16;
      font-weight: 700;
      text-decoration: none;
      padding: 12px 22px;
      border-radius: 8px;
      margin-bottom: 24px;
      transition: filter 0.15s ease;
      border: none;
      cursor: pointer;
      font-size: 0.95rem;
    }
    .btn:hover { filter: brightness(1.08); }
    .token-box {
      display: none;
      background: #16241d;
      border: 1px solid #2b5741;
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 24px;
    }
    .no-admin-box {
      display: none;
      background: #2a2115;
      border: 1px solid #6b4e1d;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 24px;
      font-size: 0.9rem;
      color: #fcd34d;
      line-height: 1.45;
    }
    .token-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 10px;
    }
    .token-title { font-size: 0.9rem; font-weight: 600; color: #86efac; }
    .btn-copy {
      background: #2b5741;
      color: #ecfdf5;
      border: 1px solid #49cc90;
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-copy:hover { background: #366d52; }
    .token-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      color: #d1d5db;
      background: #121212;
      padding: 10px;
      border-radius: 6px;
      word-break: break-all;
      max-height: 76px;
      overflow-y: auto;
    }
    h2 { font-size: 1.1rem; margin-bottom: 14px; color: #f3f4f6; }
    ol { padding-left: 20px; display: flex; flex-direction: column; gap: 10px; line-height: 1.5; }
    code {
      background: #2b2b2b;
      color: #86efac;
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 0.9em;
    }
    .note {
      margin-top: 20px;
      padding: 12px 14px;
      background: #252525;
      border-left: 3px solid #49cc90;
      border-radius: 6px;
      font-size: 0.88rem;
      color: #d1d5db;
    }
  </style>
</head>
<body>
  <main class="card">
    <h1>API de Recetas y Planificación</h1>
    <p class="subtitle">Servidor activo. Desde aquí puedes abrir la documentación interactiva para probar todos los endpoints.</p>

    <a class="btn" href="/api/docs">Abrir Swagger UI &rarr;</a>

    <section id="token-box" class="token-box">
      <div class="token-header">
        <span id="token-label" class="token-title">Access Token de Admin activo</span>
        <button id="copy-btn" class="btn-copy" type="button">Copiar token</button>
      </div>
      <div id="token-value" class="token-value"></div>
    </section>

    <section id="no-admin-box" class="no-admin-box">
      ⚠️ <strong>Sin Access Token de administrador activo.</strong> Inicia sesión en Swagger con una cuenta admin (<code>POST /auth/login</code>) para que aparezca aquí listo para copiar.
    </section>

    <h2>¿Cómo autenticarse en Swagger?</h2>
    <ol>
      <li>Entra en Swagger pulsando el botón verde de arriba.</li>
      <li>Despliega <code>POST /auth/register</code>, pulsa <strong>Try it out</strong> y deja los valores de ejemplo (o cámbialos).</li>
      <li>Pulsa <strong>Execute</strong> y copia el valor del campo <code>accessToken</code> de la respuesta (sin comillas).</li>
      <li>Haz clic en el botón <strong>Authorize</strong> (arriba a la derecha), pega el token y pulsa <strong>Authorize</strong>.</li>
      <li>¡Listo! Ya puedes probar rutas protegidas como <code>GET /auth/me</code>.</li>
    </ol>

    <div class="note">
      Si el usuario de ejemplo ya estaba registrado, usa <code>POST /auth/login</code> con el mismo correo y contraseña para obtener un token nuevo.
    </div>
  </main>

  <script>
    (function () {
      const serverAdminToken = ${JSON.stringify(serverAdminToken)};

      function getSwaggerToken() {
        try {
          const raw = localStorage.getItem('authorized');
          if (!raw) return '';
          const parsed = JSON.parse(raw);
          const entry = parsed?.bearer || Object.values(parsed).find((v) => v && v.value);
          return typeof entry?.value === 'string' ? entry.value : '';
        } catch {
          return '';
        }
      }

      function decodePayload(jwt) {
        try {
          const base64 = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
          return JSON.parse(atob(base64));
        } catch {
          return null;
        }
      }

      function isValidAdminToken(jwt) {
        if (!jwt) return null;
        const payload = decodePayload(jwt);
        if (!payload || payload.esAdmin !== true) return null;
        if (payload.exp && payload.exp * 1000 <= Date.now()) return null;
        return payload;
      }

      const candidates = [serverAdminToken, getSwaggerToken()];
      let activeToken = '';
      let activePayload = null;

      for (const candidate of candidates) {
        const payload = isValidAdminToken(candidate);
        if (payload) {
          activeToken = candidate;
          activePayload = payload;
          break;
        }
      }

      if (!activeToken || !activePayload) {
        document.getElementById('no-admin-box').style.display = 'block';
        return;
      }

      const box = document.getElementById('token-box');
      const label = document.getElementById('token-label');
      const valueEl = document.getElementById('token-value');
      const copyBtn = document.getElementById('copy-btn');

      if (activePayload.usuario) {
        label.textContent = '👑 Access Token de Admin activo (@' + activePayload.usuario + ')';
      }
      valueEl.textContent = activeToken;
      box.style.display = 'block';

      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(activeToken);
        copyBtn.textContent = '¡Copiado!';
        setTimeout(() => { copyBtn.textContent = 'Copiar token'; }, 1500);
      });
    })();
  </script>
</body>
</html>`;
  }
}