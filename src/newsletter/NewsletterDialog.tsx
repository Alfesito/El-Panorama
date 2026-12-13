import { useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import { getNewsletterErrorMessage, subscribeToNewsletter } from './newsletterApi';
import {
  EMAIL_MAX_LENGTH,
  normalizeEmail,
  validateNewsletterInput,
  type NewsletterFieldErrors,
} from './newsletterValidation';
import './NewsletterDialog.css';

type Status = 'idle' | 'submitting' | 'success' | 'error';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export default function NewsletterDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const formStartedAtRef = useRef<number>(0);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const [email, setEmail] = useState('');
  const [acceptedConditions, setAcceptedConditions] = useState(false);
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [fieldErrors, setFieldErrors] = useState<NewsletterFieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [status, setStatus] = useState<Status>('idle');

  const conditionsUrl = (import.meta.env.VITE_CONDITIONS_URL ?? '').trim();
  const turnstileSiteKey = (
    import.meta.env.VITE_TURNSTILE_SITE_KEY ||
    '0x4AAAAAAGt3CCn1E3QXp2Ze'
  ).trim();
  const isSubmitting = status === 'submitting';

  function openDialog() {
    setEmail('');
    setAcceptedConditions(false);
    setWebsite('');
    setTurnstileToken('');
    setFieldErrors({});
    setSubmitError('');
    setStatus('idle');
    formStartedAtRef.current = Date.now();

    if (!dialogRef.current?.open) dialogRef.current?.showModal();

    // Render Turnstile after dialog is open (if configured)
    if (turnstileSiteKey) {
      setTimeout(() => {
        void renderTurnstileWidget();
      }, 0);
    }
  }

  async function renderTurnstileWidget() {
    if (!turnstileSiteKey || !turnstileContainerRef.current) return;
    try {
      // load script
      if (!window.turnstile) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
          if (existing) {
            existing.addEventListener('load', () => resolve());
            existing.addEventListener('error', () => reject(new Error('fail')));
            // if already loaded
            if ((existing as HTMLScriptElement).getAttribute('data-loaded') === 'true' || window.turnstile) {
              resolve();
              return;
            }
            return;
          }
          const script = document.createElement('script');
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          script.async = true;
          script.onload = () => {
            script.setAttribute('data-loaded', 'true');
            resolve();
          };
          script.onerror = () => reject(new Error('fail'));
          document.head.appendChild(script);
        });
      }
      if (!window.turnstile || !turnstileContainerRef.current) return;
      // remove old widget if any
      if (turnstileWidgetIdRef.current) {
        try { window.turnstile.remove(turnstileWidgetIdRef.current); } catch { /* ignore */ }
        turnstileWidgetIdRef.current = null;
      }
      turnstileContainerRef.current.innerHTML = '';
      turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: turnstileSiteKey,
        action: 'newsletter_subscribe',
        callback: (token: string) => setTurnstileToken(token || ''),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    } catch {
      // ignore load errors; submission will be blocked if required
    }
  }

  function closeDialog() {
    if (status === 'submitting') return;
    dialogRef.current?.close();
  }

  function cancelDialog(event: SyntheticEvent<HTMLDialogElement>) {
    if (status === 'submitting') event.preventDefault();
  }

  function closeOnDialogBackdrop(event: SyntheticEvent<HTMLDialogElement>) {
    // The dialog itself receives backdrop clicks; form controls do not.
    if (event.target !== dialogRef.current || status === 'submitting') return;
    dialogRef.current.close();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'submitting') return;

    const errors = validateNewsletterInput(email, acceptedConditions);
    setFieldErrors(errors);
    setSubmitError('');

    if (errors.email || errors.consent) {
      setStatus('idle');
      return;
    }

    if (turnstileSiteKey && !turnstileToken) {
      setSubmitError('Completa la verificación de seguridad.');
      setStatus('error');
      return;
    }

    setStatus('submitting');

    try {
      await subscribeToNewsletter(normalizeEmail(email), acceptedConditions, {
        website,
        formStartedAt: formStartedAtRef.current,
        turnstileToken: turnstileToken || undefined,
      });
      setEmail('');
      setAcceptedConditions(false);
      setWebsite('');
      setTurnstileToken('');
      setFieldErrors({});
      setStatus('success');
    } catch (error: unknown) {
      setSubmitError(getNewsletterErrorMessage(error));
      setStatus('error');
      // reset turnstile on error so user can retry
      if (turnstileSiteKey && window.turnstile && turnstileWidgetIdRef.current) {
        try { window.turnstile.reset(turnstileWidgetIdRef.current); } catch { /* ignore */ }
      }
      setTurnstileToken('');
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="newsletter-toggle"
        onClick={openDialog}
      >
        Recibir newsletter
      </button>

      <dialog
        ref={dialogRef}
        className="newsletter-dialog"
        aria-labelledby="newsletter-dialog-title"
        onCancel={cancelDialog}
        onClose={() => triggerRef.current?.focus()}
        onClick={closeOnDialogBackdrop}
      >
        <div className="newsletter-dialog-inner">
          <header className="newsletter-dialog-header">
            <h2 id="newsletter-dialog-title">
              {status === 'success'
                ? 'Solicitud recibida'
                : 'Recibir newsletter'}
            </h2>
            <button
              type="button"
              className="newsletter-close"
              aria-label="Cerrar diálogo"
              onClick={closeDialog}
              disabled={isSubmitting}
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>

          {status === 'success' ? (
            <section className="newsletter-success" role="status">
              <p id="newsletter-dialog-description">
                Solicitud enviada correctamente. Revisa tu correo si se requiere
                confirmación para completar la suscripción.
              </p>
              <div className="newsletter-actions">
                <button
                  type="button"
                  className="newsletter-primary"
                  onClick={closeDialog}
                >
                  Cerrar
                </button>
              </div>
            </section>
          ) : (
            <form
              className="newsletter-form"
              noValidate
              aria-busy={isSubmitting}
              aria-describedby="newsletter-dialog-description"
              onSubmit={(event) => void handleSubmit(event)}
            >
              <p id="newsletter-dialog-description" className="newsletter-intro">
                Introduce tu correo y acepta las condiciones para recibir la
                newsletter.
              </p>

              <div className="newsletter-field newsletter-honeypot" aria-hidden="true">
                <label htmlFor="newsletter-website">Website</label>
                <input
                  id="newsletter-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="newsletter-field">
                <label htmlFor="newsletter-email">Correo electrónico</label>
                <input
                  id="newsletter-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((current) => ({ ...current, email: undefined }));
                    }
                  }}
                  placeholder="tu@correo.es"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  required
                  maxLength={EMAIL_MAX_LENGTH}
                  disabled={isSubmitting}
                  autoFocus
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? 'newsletter-email-error' : undefined}
                />
                {fieldErrors.email && (
                  <p id="newsletter-email-error" className="newsletter-error" role="alert">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="newsletter-consent-field">
                <div className="newsletter-consent-row">
                  <input
                    id="newsletter-consent"
                    name="consent"
                    type="checkbox"
                    checked={acceptedConditions}
                    onChange={(event) => {
                      setAcceptedConditions(event.target.checked);
                      if (fieldErrors.consent) {
                        setFieldErrors((current) => ({
                          ...current,
                          consent: undefined,
                        }));
                      }
                    }}
                    required
                    disabled={isSubmitting}
                    aria-invalid={fieldErrors.consent ? true : undefined}
                    aria-describedby={
                      fieldErrors.consent ? 'newsletter-consent-error' : undefined
                    }
                  />
                  <label htmlFor="newsletter-consent">
                    Acepto las condiciones para recibir la newsletter.
                  </label>
                </div>

                {conditionsUrl && (
                  <a
                    className="newsletter-conditions-link"
                    href={conditionsUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Consultar las condiciones
                  </a>
                )}

                {fieldErrors.consent && (
                  <p id="newsletter-consent-error" className="newsletter-error" role="alert">
                    {fieldErrors.consent}
                  </p>
                )}
              </div>

              {turnstileSiteKey && (
                <div className="newsletter-turnstile" ref={turnstileContainerRef} />
              )}

              {status === 'error' && submitError && (
                <p className="newsletter-error newsletter-submit-error" role="alert">
                  {submitError}
                </p>
              )}

              <div className="newsletter-actions">
                <button
                  type="button"
                  className="newsletter-secondary"
                  onClick={closeDialog}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="newsletter-primary"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Enviando…' : 'Unirme'}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
