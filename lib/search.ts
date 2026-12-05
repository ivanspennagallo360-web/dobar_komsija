// Pretraga bez obzira na kvačice i pismo: „petrovic“ nalazi „Petrović“,
// „djordjevic“ nalazi „Đorđević“, a ćirilica se prevodi u latinicu.

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i',
  ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
}

export function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[а-шђјљњћџ]/g, (char) => CYRILLIC_TO_LATIN[char] ?? char)
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Delovi upita; telefonski brojevi se svode na cifre u domaćem formatu (06…). */
export function searchTokens(query: string): string[] {
  return normalizeForSearch(query)
    .split(' ')
    .filter(Boolean)
    .map((token) => {
      if (/^\+?[\d()/.-]+$/.test(token)) {
        const digits = token.replace(/\D/g, '')
        if (digits.startsWith('00381')) return '0' + digits.slice(5)
        if (digits.startsWith('381')) return '0' + digits.slice(3)
        return digits
      }
      return token
    })
    .filter(Boolean)
}

/** Svaki deo upita mora da se nađe u tekstu (AND). */
export function matchesSearch(haystack: string, tokens: string[]): boolean {
  return tokens.every((token) => haystack.includes(token))
}
