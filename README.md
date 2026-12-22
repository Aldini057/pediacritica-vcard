# Tarjeta Digital VCard – Instituto Pediacrítica® (v2)

Tarjeta digital **mobile-first**, ultraligera y con soporte offline (**PWA**), construida con HTML5 semántico, CSS3 puro y JavaScript ES6+ Vanilla (sin frameworks ni backend).

## Estructura del Proyecto

```text
/
├── index.html                    # Vista principal (institucional o ?perfil=slug)
├── manifest.json                 # Configuración PWA
├── sw.js                         # Service Worker (Cache First)
├── _headers                      # Cabeceras HTTP para Cloudflare Pages (.vcf)
├── css/styles.css                # Estilos clínica premium (max-width: 480px)
├── js/
│   ├── app.js                    # Hidratación desde JSON, 4 modales WA, clipboard, Web Share
│   └── qr.js                     # Generador QR ISO/IEC 18004 puro (SVG + Canvas PNG)
├── data/profiles.json            # Fuente de datos modular (instituto + fundador)
├── vcf/
│   ├── pediacritica.vcf          # vCard 3.0 estática institucional
│   └── dr-luis-ruben-miranda.vcf # vCard 3.0 estática (cortesía fundador)
├── assets/
│   ├── logo-placeholder.svg      # Logotipo SVG placeholder
│   ├── icon-192.png              # Ícono PWA 192×192
│   ├── icon-512.png              # Ícono PWA 512×512
│   └── og-card.png               # Imagen Open Graph 1200×630
└── scripts/embed-vcard-photo.mjs # Utilidad para incrustar foto JPEG (< 40 KB) en .vcf
```

## Perfiles Soportados (Data-Driven)

- **Institucional (por defecto):** `/`
- **Cortesía Fundador (demo Fase 2):** `/?perfil=dr-luis-ruben-miranda` (también soporta `?medico=dr-luis-ruben-miranda`)

Para agregar más médicos en la Fase 2, basta con añadir la entrada en `data/profiles.json` y colocar su archivo estático `.vcf` en `/vcf/`.

## Incrustar Logotipo Final en `.vcf`

Cuando se entregue el logotipo definitivo en formato JPEG (**menor a 40 KB**):

```bash
node scripts/embed-vcard-photo.mjs vcf/pediacritica.vcf ruta/logo-final.jpg
```

El script valida el tamaño, aplica *line folding* RFC 2426 (75 caracteres) y agrega la propiedad `PHOTO;ENCODING=b;TYPE=JPEG:...` antes de `END:VCARD`.

## Activar Analítica (Umami Cloud)

Todos los CTA clave ya incluyen el atributo `data-umami-event="..."`. Para activar el seguimiento en producción, descomenta la etiqueta `<script defer>` en `index.html` y reemplaza `TU-WEBSITE-ID-AQUI` por tu `data-website-id`.

## Despliegue en Cloudflare Pages

- **Build command:** *(vacío — sitio estático)*
- **Build output directory:** `/`
- El archivo `_headers` en la raíz configura `Content-Type: text/vcard; charset=utf-8` y `Content-Disposition: inline` para `/vcf/*.vcf` (para abrir la ficha de contacto directamente en iOS Safari), y deshabilita el caché HTTP en `/sw.js`.
