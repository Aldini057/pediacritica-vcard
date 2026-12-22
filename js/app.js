import { renderQrSvg, drawQrToCanvas } from './qr.js';

let activeProfile = null;
let lastFocusedElement = null;
let toastTimer = null;

function $(id) {
  return document.getElementById(id);
}

function buildWaUrl(number, message) {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

function buildMailtoUrl(email, subject, body) {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  // URLSearchParams encodes spaces as '+', normalize to '%20' for universal email client compatibility
  return `mailto:${email}?${params.toString().replace(/\+/g, '%20')}`;
}

function formatDateMx(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function showToast(message) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2400);
}

async function copyText(text, successMsg) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    showToast(successMsg);
  } catch {
    showToast('No se pudo copiar automáticamente');
  }
}

function renderList(container, items, itemClass) {
  if (!container || !Array.isArray(items)) return;
  container.textContent = '';
  const frag = document.createDocumentFragment();
  for (const label of items) {
    const li = document.createElement('li');
    li.className = itemClass;
    li.textContent = label;
    frag.appendChild(li);
  }
  container.appendChild(frag);
}

function applyProfile(profile) {
  activeProfile = profile;
  document.title = `${profile.title} · Tarjeta Digital 24/7`;

  const backBar = $('doctor-back-bar');
  const logoImg = $('profile-logo');
  const monogram = $('profile-monogram');
  const roleTag = $('profile-role-tag');
  const switcherLink = $('profile-switcher-link');

  if (profile.isDoctor) {
    backBar.hidden = false;
    logoImg.hidden = true;
    monogram.hidden = false;
    monogram.textContent = profile.initials || 'DR';
    roleTag.hidden = false;
    roleTag.textContent = profile.roleTag || '';
    if (switcherLink) {
      switcherLink.href = './';
      switcherLink.textContent = '← Ver tarjeta institucional (Instituto Pediacrítica®)';
    }
  } else {
    backBar.hidden = true;
    logoImg.hidden = false;
    logoImg.src = profile.logo || './assets/logo-placeholder.svg';
    logoImg.alt = `Logotipo de ${profile.title}`;
    monogram.hidden = true;
    roleTag.hidden = true;
    if (switcherLink) {
      switcherLink.href = './?perfil=dr-luis-ruben-miranda';
      switcherLink.textContent = 'Ver demo Fase 2: Perfil de cortesía del Fundador →';
    }
  }

  $('profile-title').textContent = profile.title;
  $('profile-subtitle').textContent = profile.subtitle;
  $('sticky-title').textContent = profile.title;

  const badgeText = (profile.badge || '').replace(/^★\s*/, '');
  $('profile-badge').textContent = badgeText;

  // Static vCard links (both hero and sticky bar)
  const vcfLinks = [$('btn-save-contact'), $('btn-save-contact-sticky')];
  for (const link of vcfLinks) {
    if (!link) continue;
    link.href = profile.vcfUrl;
    link.setAttribute('download', profile.vcfFileName || 'contacto.vcf');
  }

  // Emergency & Directions
  $('btn-emergency-call').href = profile.emergencyPhoneHref;
  $('emergency-phone-display').textContent = profile.emergencyPhoneDisplay;
  $('emergency-micro-notice').textContent = profile.emergencyMicroNotice;
  $('btn-maps').href = profile.googleMapsUrl;
  $('btn-waze').href = profile.wazeUrl;
  $('directions-note').textContent = profile.directionsNote;

  // WhatsApp & Actions
  $('btn-whatsapp-citas').href = buildWaUrl(profile.whatsappNumber, profile.whatsappCitasMessage);
  $('btn-interconsulta').href = buildWaUrl(profile.whatsappNumber, profile.whatsappInterconsultaMessage);
  $('cfdi-hours-label').textContent = profile.adminHours;
  $('seguros-hours-label').textContent = profile.adminHours;
  $('modal-cfdi-hours').textContent = profile.adminHours;
  $('modal-seguros-hours').textContent = profile.adminHours;
  $('modal-cfdi-notice').textContent = profile.cfdiNotice;
  $('modal-cfdi-privacy').textContent = profile.privacyLegend;
  $('modal-seguros-privacy').textContent = profile.privacyLegend;

  // Email
  $('email-display').textContent = profile.email;
  $('btn-send-email').href = buildMailtoUrl(profile.email, profile.emailSubject, profile.emailBody);

  // Google Reviews
  $('btn-reviews').href = profile.googleReviewsUrl;
  $('trust-badge').href = profile.googleReviewsUrl;

  // Accordions
  $('services-count').textContent = String(profile.services247.length);
  renderList($('services-list'), profile.services247, 'service-pill');
  $('subspecialties-count').textContent = String(profile.subspecialties.length);
  renderList($('subspecialties-list'), profile.subspecialties, 'chip');

  // Social & Legal
  $('link-website').href = profile.social.website;
  $('link-instagram').href = profile.social.instagram;
  $('link-facebook').href = profile.social.facebook;
  $('office-phone-link').href = profile.officePhoneHref;
  $('office-phone-link').textContent = `Tel. Oficina: ${profile.officePhoneDisplay}`;
  $('legal-cofepris').textContent = profile.legal.cofepris;
  $('qr-profile-label').textContent = profile.title;
}

function openModal(modalId) {
  const modal = $(modalId);
  if (!modal) return;
  lastFocusedElement = document.activeElement;
  modal.hidden = false;
  document.body.classList.add('modal-open');

  if (modalId === 'modal-qr') {
    const currentUrl = window.location.href;
    $('qr-container').innerHTML = renderQrSvg(currentUrl, 216, 3, '#0B3B60');
    $('qr-url-preview').textContent = currentUrl;
  }

  const focusTarget = modal.querySelector('input, button, a');
  if (focusTarget) focusTarget.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  const anyOpen = document.querySelector('.modal-backdrop:not([hidden])');
  if (!anyOpen) {
    document.body.classList.remove('modal-open');
  }
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
  }
}

function setupModals() {
  document.querySelectorAll('[data-open-modal]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      openModal(trigger.getAttribute('data-open-modal'));
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal(btn.closest('.modal-backdrop'));
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const openBackdrop = document.querySelector('.modal-backdrop:not([hidden])');
      if (openBackdrop) closeModal(openBackdrop);
    }
  });
}

function setupForms() {
  const cfdiForm = $('form-facturacion');
  if (cfdiForm) {
    cfdiForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const patient = $('cfdi-patient').value.trim() || '___';
      const email = $('cfdi-email').value.trim() || '___';
      const methodInput = cfdiForm.querySelector('input[name="paymentMethod"]:checked');
      const paymentMethod = methodInput ? methodInput.value : '___';
      const csfReady = $('cfdi-check-csf').checked ? 'Sí, la adjunto aquí' : 'Pendiente de adjuntar';
      const receiptReady = $('cfdi-check-receipt').checked ? 'Sí, la adjunto aquí' : 'Pendiente de adjuntar';

      const message = [
        `Hola ${activeProfile.isDoctor ? `${activeProfile.title} / ` : ''}Instituto Pediacrítica, solicito facturación (CFDI):`,
        `• Paciente: ${patient}`,
        `• Correo para envío: ${email}`,
        `• Método de pago: ${paymentMethod}`,
        '• Uso de CFDI: D01 (Honorarios médicos y gastos hospitalarios)',
        `• Constancia de Situación Fiscal (CSF): ${csfReady}`,
        `• Foto del recibo: ${receiptReady}`,
      ].join('\n');

      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      closeModal($('modal-facturacion'));
    });
  }

  const gmmForm = $('form-seguros');
  if (gmmForm) {
    gmmForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const patient = $('gmm-patient').value.trim() || '___';
      const insurer = $('gmm-insurer').value.trim() || '___';
      const dateRaw = $('gmm-date').value;
      const dateText = dateRaw ? formatDateMx(dateRaw) : '___';

      const message = [
        `Hola ${activeProfile.isDoctor ? `${activeProfile.title} / ` : ''}Instituto Pediacrítica, solicito Informe Médico (Seguro GMM):`,
        `• Nombre del paciente: ${patient}`,
        `• Aseguradora: ${insurer}`,
        `• Fecha de estancia/consulta: ${dateText}`,
      ].join('\n');

      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      closeModal($('modal-seguros'));
    });
  }
}

function setupActions() {
  $('btn-copy-email').addEventListener('click', () => {
    const email = activeProfile ? activeProfile.email : 'pediacritica@gmail.com';
    copyText(email, 'Correo copiado');
  });

  $('btn-copy-url').addEventListener('click', () => {
    copyText(window.location.href, 'Enlace copiado');
  });

  $('btn-share').addEventListener('click', async () => {
    const url = window.location.href;
    const title = activeProfile ? activeProfile.title : 'Instituto Pediacrítica®';
    const text = activeProfile
      ? activeProfile.shareText
      : 'Tarjeta Digital de Instituto Pediacrítica® · Urgencias Pediátricas 24/7';

    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    copyText(url, 'Enlace copiado para compartir');
  });

  $('btn-download-qr').addEventListener('click', () => {
    const canvas = document.createElement('canvas');
    const url = window.location.href;
    const label = activeProfile ? activeProfile.title : 'Instituto Pediacrítica®';
    const fileSlug = activeProfile ? activeProfile.slug : 'pediacritica';

    drawQrToCanvas(canvas, url, label);
    const link = document.createElement('a');
    link.download = `qr-${fileSlug}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('QR descargado');
  });
}

function setupStickyBar() {
  const heroBtn = $('btn-save-contact');
  const stickyBar = $('sticky-bar');
  const stickyBtn = $('btn-save-contact-sticky');
  if (!heroBtn || !stickyBar || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      const show = !entry.isIntersecting && entry.boundingClientRect.bottom < 0;
      stickyBar.classList.toggle('is-visible', show);
      stickyBar.setAttribute('aria-hidden', show ? 'false' : 'true');
      if (stickyBtn) stickyBtn.tabIndex = show ? 0 : -1;
    },
    { threshold: 0 }
  );
  observer.observe(heroBtn);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline cache is progressive enhancement; fail silently if blocked
      });
    });
  }
}

async function init() {
  setupModals();
  setupForms();
  setupActions();
  setupStickyBar();
  registerServiceWorker();

  try {
    const response = await fetch('./data/profiles.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    const params = new URLSearchParams(window.location.search);
    const requestedSlug = (params.get('perfil') || params.get('medico') || '').trim().toLowerCase();
    const fallbackSlug = data.defaultProfile || 'instituto';
    const profile =
      (requestedSlug && data.profiles && data.profiles[requestedSlug]) ||
      (data.profiles && data.profiles[fallbackSlug]);

    if (profile) applyProfile(profile);
  } catch (err) {
    console.error('No se pudo cargar /data/profiles.json:', err);
  }
}

init();
