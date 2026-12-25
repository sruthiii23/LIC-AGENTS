export interface ValidationResult<T = Record<string, string>> {
  valid: boolean;
  errors: T;
}

const MOBILE_RE = /^[0-9]{10}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function normalizeMobile(input: string): string {
  return input.replace(/\D/g, '').slice(-10);
}

export function isValidMobile(mobile: string): boolean {
  return MOBILE_RE.test(mobile.trim());
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function validateLeadForm(input: {
  customer_name: string;
  primary_mobile: string;
  alt_mobile?: string;
  email?: string;
  area: string;
  source_id: string;
  product_id: string;
  stage_id: string;
  agent_id: string;
  expected_annual_premium: string | number;
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.customer_name || input.customer_name.trim().length < 2) {
    errors.customer_name = 'Customer name must be at least 2 characters.';
  }

  const normalized = normalizeMobile(input.primary_mobile || '');
  if (!input.primary_mobile.trim()) {
    errors.primary_mobile = 'Primary mobile number is required.';
  } else if (!MOBILE_RE.test(input.primary_mobile.trim()) && !MOBILE_RE.test(normalized)) {
    errors.primary_mobile = 'Enter a valid 10-digit mobile number.';
  }

  if (input.alt_mobile && input.alt_mobile.trim()) {
    if (!MOBILE_RE.test(input.alt_mobile.trim())) {
      errors.alt_mobile = 'Alternative mobile must be a valid 10-digit number.';
    }
  }

  if (input.email && input.email.trim()) {
    if (!isValidEmail(input.email)) {
      errors.email = 'Enter a valid email address.';
    }
  }

  if (!input.area || input.area.trim().length < 2) {
    errors.area = 'Area / locality is required.';
  }

  if (!input.source_id) errors.source_id = 'Select a lead source.';
  if (!input.product_id) errors.product_id = 'Select a product interest.';
  if (!input.stage_id) errors.stage_id = 'Select an initial stage.';
  if (!input.agent_id) errors.agent_id = 'Select an assigned agent.';

  const prem = typeof input.expected_annual_premium === 'number'
    ? input.expected_annual_premium
    : Number(input.expected_annual_premium);
  if (Number.isNaN(prem) || prem < 0) {
    errors.expected_annual_premium = 'Expected premium must be a non-negative number.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateLoginForm(email: string, password: string): ValidationResult {
  const errors: Record<string, string> = {};
  if (!email.trim() || !isValidEmail(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!password || password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateTargetValues(values: {
  leads_target: number;
  meetings_target: number;
  policies_target: number;
  premium_target: number;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (!Number.isFinite(values.leads_target) || values.leads_target < 0) {
    errors.leads_target = 'Leads target must be 0 or greater.';
  }
  if (!Number.isFinite(values.meetings_target) || values.meetings_target < 0) {
    errors.meetings_target = 'Meetings target must be 0 or greater.';
  }
  if (!Number.isFinite(values.policies_target) || values.policies_target < 0) {
    errors.policies_target = 'Policies target must be 0 or greater.';
  }
  if (!Number.isFinite(values.premium_target) || values.premium_target < 0) {
    errors.premium_target = 'Premium target must be 0 or greater.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
