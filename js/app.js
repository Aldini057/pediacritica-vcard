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

function showToast(message, duration = 2600) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, duration);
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

function setFormError(errorId, message, focusEl) {
  const errEl = $(errorId);
  if (errEl) {
    errEl.textContent = message;
    errEl.hidden = !message;
  }
  if (focusEl && typeof focusEl.focus === 'function') {
    focusEl.focus();
  }
}

function clearFormError(errorId) {
  const errEl = $(errorId);
  if (errEl) {
    errEl.textContent = '';
    errEl.hidden = true;
  }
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
      switcherLink.textContent = 'Ver demo: Perfil del Fundador →';
    }
  }

  $('profile-title').textContent = profile.title;
  $('profile-subtitle').textContent = profile.subtitle;
  $('sticky-title').textContent = profile.title;

  const badgeText = (profile.badge || '').replace(/^★\s*/, '');
  $('profile-badge').textContent = badgeText;

  // vCard links (NO download attribute so iOS Safari opens inline preview)
  const vcfLinks = [$('btn-save-contact'), $('btn-save-contact-sticky')];
  for (const link of vcfLinks) {
    if (!link) continue;
    link.href = profile.vcfUrl;
    link.removeAttribute('download');
  }

  // Emergency & Phone bar
  $('btn-emergency-call').href = profile.emergencyPhoneHref;
  $('emergency-phone-display').textContent = profile.emergencyPhoneDisplay;
  $('phone-inline-link').href = profile.emergencyPhoneHref;
  $('phone-inline-number').textContent = profile.emergencyPhoneDisplay;

  // Maps, Reviews & Web tiles
  $('tile-ubicacion').href = profile.googleMapsUrl;
  $('tile-opiniones').href = profile.googleReviewsUrl;
  $('trust-badge').href = profile.googleReviewsUrl;
  $('tile-web').href = profile.social.website;

  // Email modal
  $('email-display').textContent = profile.email;
  $('btn-send-email').href = buildMailtoUrl(profile.email, profile.emailSubject, profile.emailBody);

  // Modal tags, reminder & privacy notes
  if (profile.cfdiTag) $('modal-cfdi-tag').textContent = profile.cfdiTag;
  if (profile.cfdiReminder) $('modal-cfdi-reminder').textContent = profile.cfdiReminder;
  if (profile.segurosTag) $('modal-seguros-tag').textContent = profile.segurosTag;
  if (profile.interconsultaTag) $('modal-interconsulta-tag').textContent = profile.interconsultaTag;
  if (profile.privacyLegend) {
    document.querySelectorAll('[data-privacy-note]').forEach((el) => {
      el.textContent = profile.privacyLegend;
    });
  }

  // Accordions
  $('services-count').textContent = String(profile.services247.length);
  renderList($('services-list'), profile.services247, 'service-pill');
  $('subspecialties-count').textContent = String(profile.subspecialties.length);
  renderList($('subspecialties-list'), profile.subspecialties, 'chip');

  // Social & Legal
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

  // Clear any prior validation banner when opening
  modal.querySelectorAll('.form-error').forEach((errEl) => {
    errEl.textContent = '';
    errEl.hidden = true;
  });

  if (modalId === 'modal-qr') {
    const currentUrl = window.location.href;
    $('qr-container').innerHTML = renderQrSvg(currentUrl, 200, 3, '#0B3B60');
    $('qr-url-preview').textContent = currentUrl;
  }

  const focusTarget = modal.querySelector('input, select, button, a');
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

function getProfilePrefix() {
  return activeProfile && activeProfile.isDoctor ? `${activeProfile.title} / ` : '';
}

function wireErrorClear(form, errorId) {
  form.querySelectorAll('input, select').forEach((control) => {
    control.addEventListener('input', () => clearFormError(errorId));
    control.addEventListener('change', () => clearFormError(errorId));
  });
}

function setupForms() {
  // 1. Citas / Orientación
  const citasForm = $('form-citas');
  if (citasForm) {
    wireErrorClear(citasForm, 'error-citas');
    citasForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const patientEl = $('citas-patient');
      const ageEl = $('citas-age');
      const reasonEl = $('citas-reason');

      const patient = patientEl.value.trim();
      const age = ageEl.value.trim();
      const reason = reasonEl.value;

      if (!patient) {
        setFormError('error-citas', 'Ingresa el nombre del paciente.', patientEl);
        return;
      }
      if (!age) {
        setFormError('error-citas', 'Ingresa la edad del paciente.', ageEl);
        return;
      }

      const message = `Hola ${getProfilePrefix()}Instituto Pediacrítica, solicito ${reason} para el paciente ${patient} (${age}).`;
      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      citasForm.reset();
      clearFormError('error-citas');
      closeModal($('modal-citas'));
    });
  }

  // 2. Facturación (CFDI)
  const cfdiForm = $('form-facturacion');
  if (cfdiForm) {
    wireErrorClear(cfdiForm, 'error-facturacion');
    cfdiForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const patientEl = $('cfdi-patient');
      const emailEl = $('cfdi-email');
      const methodInput = cfdiForm.querySelector('input[name="paymentMethod"]:checked');

      const patient = patientEl.value.trim();
      const email = emailEl.value.trim();
      const paymentMethod = methodInput ? methodInput.value : 'Tarjeta';

      if (!patient) {
        setFormError('error-facturacion', 'Ingresa el nombre del paciente.', patientEl);
        return;
      }
      if (!email || !emailEl.checkValidity()) {
        setFormError('error-facturacion', 'Ingresa un correo electrónico válido para tu factura.', emailEl);
        return;
      }

      const message = [
        `Hola ${getProfilePrefix()}Instituto Pediacrítica, solicito facturación (CFDI D01):`,
        `• Paciente: ${patient}`,
        `• Correo: ${email}`,
        `• Método de pago: ${paymentMethod}`,
        'Adjunto mi CSF actualizada y foto del recibo.',
      ].join('\n');

      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      cfdiForm.reset();
      clearFormError('error-facturacion');
      closeModal($('modal-facturacion'));
    });
  }

  // 3. Informes Médicos (Seguros)
  const gmmForm = $('form-seguros');
  if (gmmForm) {
    wireErrorClear(gmmForm, 'error-seguros');
    gmmForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const patientEl = $('gmm-patient');
      const insurerEl = $('gmm-insurer');
      const dateEl = $('gmm-date');

      const patient = patientEl.value.trim();
      const insurer = insurerEl.value.trim();
      const dateRaw = dateEl.value;

      if (!patient) {
        setFormError('error-seguros', 'Ingresa el nombre del paciente.', patientEl);
        return;
      }
      if (!insurer) {
        setFormError('error-seguros', 'Ingresa el nombre de la aseguradora.', insurerEl);
        return;
      }
      if (!dateRaw) {
        setFormError('error-seguros', 'Selecciona la fecha de estancia o consulta.', dateEl);
        return;
      }

      const message = [
        `Hola ${getProfilePrefix()}Instituto Pediacrítica, solicito Informe Médico (Seguro GMM):`,
        `• Paciente: ${patient}`,
        `• Aseguradora: ${insurer}`,
        `• Fecha de estancia/consulta: ${formatDateMx(dateRaw)}`,
      ].join('\n');

      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      gmmForm.reset();
      clearFormError('error-seguros');
      closeModal($('modal-seguros'));
    });
  }

  // 4. Interconsulta (Soy Pediatra)
  const interForm = $('form-interconsulta');
  if (interForm) {
    wireErrorClear(interForm, 'error-interconsulta');
    interForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeProfile) return;

      const doctorEl = $('inter-doctor');
      const specialtyEl = $('inter-specialty');
      const hospitalEl = $('inter-hospital');

      const doctorName = doctorEl.value.trim();
      const specialty = specialtyEl.value.trim();
      const hospital = hospitalEl.value.trim();

      if (!doctorName) {
        setFormError('error-interconsulta', 'Ingresa tu nombre completo.', doctorEl);
        return;
      }
      if (!specialty) {
        setFormError('error-interconsulta', 'Ingresa tu especialidad médica.', specialtyEl);
        return;
      }
      if (!hospital) {
        setFormError('error-interconsulta', 'Ingresa tu hospital o consultorio.', hospitalEl);
        return;
      }

      const message = activeProfile.isDoctor
        ? `Hola ${activeProfile.title} (Dirección de Enlace · Instituto Pediacrítica), soy ${doctorName} (${specialty}), de ${hospital}. Solicito interconsulta médica.`
        : `Hola Dirección de Enlace de Instituto Pediacrítica, soy ${doctorName} (${specialty}), de ${hospital}. Solicito interconsulta médica.`;

      window.open(buildWaUrl(activeProfile.whatsappNumber, message), '_blank', 'noopener,noreferrer');
      interForm.reset();
      clearFormError('error-interconsulta');
      closeModal($('modal-interconsulta'));
    });
  }
}

function setupActions() {
  // Subtle toast when opening inline vCard (do NOT preventDefault)
  [$('btn-save-contact'), $('btn-save-contact-sticky')].forEach((link) => {
    if (!link) return;
    link.addEventListener('click', () => {
      showToast("Abriendo contacto... En Android toca 'Abrir' si aparece abajo", 4200);
    });
  });

  // Secondary 1-tap copy phone button
  $('btn-copy-phone').addEventListener('click', () => {
    const numberToCopy = activeProfile
      ? activeProfile.emergencyPhoneCopy || activeProfile.emergencyPhoneDisplay
      : '+52 33 1769 3893';
    copyText(numberToCopy, 'Número copiado: 33 1769 3893');
  });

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
