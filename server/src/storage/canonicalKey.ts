import { MIN_FULL_ACCOUNT_DIGITS, type Entity } from '@mri/contracts';

// Keys are compared within an entity type. Never extract identifiers from free-form evidence.
export function canonicalKey(entity: Entity): string | null {
  const label = entity.label.trim().toLowerCase();
  const value = entity.normalizedValue?.trim().toLowerCase();
  if (label.length > 260 || (value && value.length > 260)) return null;
  switch (entity.type) {
    case 'amount':
      return null;
    case 'account': {
      // A model can strip masks when normalizing. Check the source label too.
      const partial = /[*•…]|##|\.\.|x{2,}|x(?=\d)|\b(?:ending|ends|last|suffix|partial|masked|redacted)\b/i;
      if (partial.test(label) || (entity.evidence && partial.test(entity.evidence))) return null;
      const number = value || label.replace(/^(?:account|acct)\b\s*(?:number|no\.?)?\s*[:#]?\s*/, '');
      if (!/^[\d -]+$/.test(number)) return null;
      const digits = number.replace(/\D/g, '');
      const stated = label.replace(/\D/g, '');
      if (stated && stated !== digits) return null;
      return digits.length >= MIN_FULL_ACCOUNT_DIGITS ? digits : null;
    }
    case 'location':
      return label || null;
    case 'person':
    case 'organization':
      for (const candidate of [value, label]) {
        if (!candidate) continue;
        const address = /^[^<>]*<([^<>]+)>$/.exec(candidate)?.[1] ?? candidate;
        const email = /^([^@\s<>]+@([^@\s<>]+))$/.exec(address);
        if (email) return entity.type === 'person' ? email[1] : email[2];
        if (entity.type === 'organization' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(candidate)) {
          return candidate;
        }
      }
      return label || null;
  }
}
