import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

const WA_PHONE_REGEX = /(?:wa\.me\/|phone=)(\+?\d[\d\s\-().]{7,20})/i;

export interface PhoneInfo {
  phone_e164: string | null;
  phone_type: 'whatsapp_confirmed' | 'mobile_whatsapp_likely' | 'landline' | 'toll_free' | 'other' | 'invalid';
  is_whatsapp_likely: boolean;
  whatsapp_url: string | null;
}

export function extractPhoneFromWhatsappUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const text = url.trim();
  if (!text) return null;

  try {
    const parsed = new URL(text.startsWith('http') ? text : `https://${text}`);
    const phoneParam = parsed.searchParams.get('phone');
    if (phoneParam) {
      const digits = phoneParam.replace(/\D/g, '');
      if (digits.length >= 10) return digits;
    }
  } catch {
    // ignore URL parse error
  }

  const match = WA_PHONE_REGEX.exec(text);
  if (match && match[1]) {
    const digits = match[1].replace(/\D/g, '');
    if (digits.length >= 10) return digits;
  }
  return null;
}

export function normalizeBrPhone(rawPhone: unknown): PhoneInfo {
  const empty: PhoneInfo = {
    phone_e164: null,
    phone_type: 'invalid',
    is_whatsapp_likely: false,
    whatsapp_url: null,
  };

  if (!rawPhone || typeof rawPhone !== 'string') return empty;
  let cleaned = rawPhone.trim();
  if (!cleaned) return empty;

  if (cleaned.toLowerCase().includes('wa.me') || cleaned.toLowerCase().includes('whatsapp')) {
    const extracted = extractPhoneFromWhatsappUrl(cleaned);
    if (extracted) cleaned = extracted;
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 8) return empty;

  if (
    digitsOnly.startsWith('0800') ||
    digitsOnly.startsWith('0300') ||
    digitsOnly.startsWith('4004') ||
    digitsOnly.startsWith('3003')
  ) {
    return {
      phone_e164: digitsOnly,
      phone_type: 'toll_free',
      is_whatsapp_likely: false,
      whatsapp_url: null,
    };
  }

  let candidate = cleaned;
  if (digitsOnly.startsWith('55') && (digitsOnly.length === 12 || digitsOnly.length === 13) && !candidate.startsWith('+')) {
    candidate = `+${digitsOnly}`;
  }

  let parsed = parsePhoneNumberFromString(candidate, 'BR');

  if (!parsed || !parsed.isValid()) {
    if (digitsOnly.length === 10 && '6789'.includes(digitsOnly[2])) {
      parsed = parsePhoneNumberFromString(`+55${digitsOnly.slice(0, 2)}9${digitsOnly.slice(2)}`, 'BR');
    } else if (digitsOnly.length === 12 && digitsOnly.startsWith('55') && '6789'.includes(digitsOnly[4])) {
      parsed = parsePhoneNumberFromString(`+55${digitsOnly.slice(2, 4)}9${digitsOnly.slice(4)}`, 'BR');
    }
    if (!parsed || !parsed.isValid()) return empty;
  }

  const e164 = parsed.number.replace(/^\+/, '');
  const numType = parsed.getType();

  if (numType === 'MOBILE' || numType === 'FIXED_LINE_OR_MOBILE') {
    return {
      phone_e164: e164,
      phone_type: 'mobile_whatsapp_likely',
      is_whatsapp_likely: true,
      whatsapp_url: `https://wa.me/${e164}`,
    };
  }

  if (numType === 'FIXED_LINE') {
    return {
      phone_e164: e164,
      phone_type: 'landline',
      is_whatsapp_likely: false,
      whatsapp_url: null,
    };
  }

  if (numType === 'TOLL_FREE' || numType === 'SHARED_COST') {
    return {
      phone_e164: e164,
      phone_type: 'toll_free',
      is_whatsapp_likely: false,
      whatsapp_url: null,
    };
  }

  return {
    phone_e164: e164,
    phone_type: 'other',
    is_whatsapp_likely: false,
    whatsapp_url: null,
  };
}

export function resolveBestWhatsapp(scrapedWa: unknown, rawPhone: unknown): PhoneInfo {
  const phoneInfo = normalizeBrPhone(rawPhone);

  if (typeof scrapedWa === 'string' && scrapedWa.trim()) {
    const waDigits = extractPhoneFromWhatsappUrl(scrapedWa);
    const waInfo = normalizeBrPhone(waDigits || scrapedWa);
    if (waInfo.phone_e164) {
      return {
        phone_e164: waInfo.phone_e164,
        phone_type: 'whatsapp_confirmed',
        is_whatsapp_likely: true,
        whatsapp_url: `https://wa.me/${waInfo.phone_e164}`,
      };
    }
    return {
      phone_e164: phoneInfo.phone_e164,
      phone_type: 'whatsapp_confirmed',
      is_whatsapp_likely: true,
      whatsapp_url: scrapedWa.trim(),
    };
  }

  return phoneInfo;
}
