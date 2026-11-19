# Arquitectura de Ciberseguridad: ¿Admin Integrado vs. Admin Separado?

## 1. Respuesta Directa: ¿Qué es mejor por seguridad?

**La opción más segura a nivel empresarial es TENER EL PANEL ADMINISTRATIVO SEPARADO de la tienda pública (o aislado detrás de un Middleware Zero-Trust con autenticación obligatoria y despliegue independiente), compartiendo únicamente la base de datos / API central.**

### ¿Por qué es mucho más seguro separar o aislar el Admin?

| Criterio de Seguridad | Admin Mezclado sin Aislamiento | Admin Separado / Blindado (Recomendado) |
| :--- | :--- | :--- |
| **Superficie de Ataque Pública** | Cualquier visitante o bot en `quavite.com` puede descubrir `/admin` e intentar ataques. | La tienda pública (`www.quavite.com`) solo expone catálogo, carrito, `/checkout` y `/rastrear`. El Admin corre en otro puerto/subdominio privado (`admin.quavite.com`). |
| **Aislamiento de Server Actions** | Las funciones que cambian precios o stock coexisten en el mismo bundle de servidor que usa el público. | El Storefront público solo tiene permisos de lectura de catálogo y creación de pedidos/reservas. |
| **Protección de Red (Zero-Trust)** | No puedes bloquear por IP el dominio principal porque bloquearías a tus compradores. | Puedes proteger el Admin con contraseña maestra, 2FA, Cloudflare Access o lista blanca de IPs sin afectar las ventas. |
| **Estabilidad de Compilación (Turbopack)** | Las escrituras de archivos locales o cargas pesadas del Admin afectan el proceso del Storefront. | Procesos desacoplados sin bloqueos ni falsos errores de caché en Turbopack. |

---Zoo wants to switch to code mode because: Implementar la arquitectura de máxima seguridad Zero-Trust (Aislamiento de Admin por Host/Puerto + Login Criptográfico con Rate-Limiting contra fuerza bruta + Cookies HttpOnly firmadas + Cabeceras de Seguridad HTTP estrictas + Aislamiento de persistencia fuera del watcher de Turbopack).

## 2. Causa Raíz del Error de Turbopack (`FinalCtaSection` / `package.json EOF`)

El error:
- `Export FinalCtaSection doesn't exist in target module ./app/page.tsx`
- `Error parsing package.json file: EOF while parsing a value`

ocurre por **dos razones técnicas combinadas en macOS con Next.js 16 Turbopack**:
1. **Vigilancia de archivos (File Watcher) sobre `.data/` y carpetas de secuencias PNG:** Cuando la base de datos local escribe en `./.data/commerce-store.json` dentro de la raíz del proyecto y además existe la carpeta `_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/` con cientos de imágenes, el watcher de Turbopack agota descriptores de archivo (`EMFILE`) o lee archivos en mitad de una escritura, reportando temporalmente que `FinalCtaSection.tsx` o `package.json` están vacíos.
2. **Solución definitiva:**
   - Mover el archivo de persistencia transaccional fuera del árbol vigilado por Turbopack (o ignorarlo en el watcher) y limpiar el caché `.next`.
   - Agregar cabeceras de seguridad (`X-Frame-Options`, `CSP`, `nosniff`), Login Administrativo con contraseña criptográfica (`ADMIN_PASSWORD`) + cookie `httpOnly` firmada, y proteger todas las acciones administrativas.
