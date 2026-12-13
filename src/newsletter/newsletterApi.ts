import { isValidEmail, normalizeEmail } from './newsletterValidation';

export type NewsletterSubmission = {
  email: string;
  consent: true;
  source: 'home';
  website?: string;
  formStartedAt?: number;
  turnstileToken?: string;
};

export class NewsletterUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NewsletterUnavailableError';
  }
}

/**
 * Sends only public form data. Resend credentials and audience/segment IDs
 * must remain on the server-side project that owns this endpoint.
 */
export async function subscribeToNewsletter(
  email: string,
  consent: boolean,
  options?: { website?: string; formStartedAt?: number; turnstileToken?: string },
): Promise<void> {
  const normalizedEmail = normalizeEmail(email);

  if (!isValidEmail(normalizedEmail)) {
    throw new NewsletterUnavailableError('Introduce un correo electrónico válido.');
  }

  if (!consent) {
    throw new NewsletterUnavailableError(
      'Debes aceptar las condiciones para unirte a la newsletter.',
    );
  }

  const endpoint = (import.meta.env.VITE_NEWSLETTER_API_URL ?? '').trim();

  if (!endpoint) {
    throw new NewsletterUnavailableError(
      'La suscripción no está disponible todavía. Falta conectar el servicio de newsletter.',
    );
  }

  const submission: NewsletterSubmission = {
    email: normalizedEmail,
    consent: true,
    source: 'home',
  };
  if (options?.website && options.website.trim()) {
    submission.website = options.website.trim();
  }
  if (typeof options?.formStartedAt === 'number' && Number.isFinite(options.formStartedAt)) {
    submission.formStartedAt = options.formStartedAt;
  }
  if (options?.turnstileToken && options.turnstileToken.trim()) {
    submission.turnstileToken = options.turnstileToken.trim();
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(submission),
    credentials: 'omit',
  });

  if (!response.ok) {
    throw new NewsletterUnavailableError(
      'No se ha podido completar la suscripción. Inténtalo de nuevo.',
    );
  }
}

export function getNewsletterErrorMessage(error: unknown): string {
  if (error instanceof NewsletterUnavailableError) return error.message;
  return 'No se ha podido completar la suscripción. Inténtalo de nuevo.';
}
