/**
 * Nook public website — Google Analytics 4 (optional).
 *
 * Replace G-XXXXXXXXXX with your GA4 Measurement ID to enable analytics.
 * While the placeholder is present, no Google Analytics script is loaded
 * and no analytics requests are made.
 *
 * Recommended GA4 conversions to mark in the Google Analytics UI:
 *   nook_release_click  — visitor opens the GitHub releases/download page
 *   nook_github_click   — visitor opens the Nook GitHub repository/issues
 *   nook_cta_click      — visitor clicks a primary page CTA button
 *   nook_contact_click  — visitor clicks an email/contact link
 */
(() => {
  'use strict';

  const GA_MEASUREMENT_ID = 'G-XXXXXXXXXX';
  const configured = /^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID) && !GA_MEASUREMENT_ID.includes('XXXX');

  window.NOOK_ANALYTICS = { id: GA_MEASUREMENT_ID, enabled: configured };
  if (!configured) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    anonymize_ip: true,
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.append(script);

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || typeof window.gtag !== 'function') return;
    const href = link.href;
    const text = (link.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    let eventName = '';
    if (/\/releases(\/|$)/.test(href)) eventName = 'nook_release_click';
    else if (/github\.com\/parenthesis-in\/nook/.test(href)) eventName = 'nook_github_click';
    else if (href.startsWith('mailto:')) eventName = 'nook_contact_click';
    else if (link.classList.contains('btn')) eventName = 'nook_cta_click';
    if (!eventName) return;
    window.gtag('event', eventName, {
      link_url: href,
      link_text: text,
      transport_type: 'beacon',
    });
  });
})();
