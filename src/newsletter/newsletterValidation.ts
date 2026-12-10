export const EMAIL_MAX_LENGTH = 320;

export type NewsletterFieldErrors = {
  email?: string;
  consent?: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);

  return (
    email.length > 0 &&
    email.length <= EMAIL_MAX_LENGTH &&
    EMAIL_PATTERN.test(email)
  );
}

export function validateNewsletterInput(
  email: string,
  consent: boolean,
): NewsletterFieldErrors {
  const errors: NewsletterFieldErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.email = 'Introduce tu correo electrónico.';
  } else if (trimmedEmail.length > EMAIL_MAX_LENGTH) {
    errors.email = 'El correo electrónico es demasiado largo.';
  } else if (!isValidEmail(trimmedEmail)) {
    errors.email = 'Introduce un correo electrónico válido.';
  }

  if (!consent) {
    errors.consent = 'Debes aceptar las condiciones para unirte a la newsletter.';
  }

  return errors;
}
