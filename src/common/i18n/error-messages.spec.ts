import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { findTranslation, translateMessage } from './error-messages';
import { resolveLocale } from './locale';

const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

// Every message the code throws (`new XException('…')`, `new XException({ message: '…' })`) and every
// custom validation message. Template placeholders become a sample value.
function thrownMessages() {
  const found = new Set<string>();
  const literal = String.raw`(['"\`])((?:\\.|(?!\1)[^\\])*)\1`;
  const patterns = [
    new RegExp(String.raw`Exception\(\s*` + literal, 'g'),
    new RegExp(String.raw`Exception\(\s*\{[^}]*?message:\s*` + literal, 'g'),
    new RegExp(String.raw`message:\s*` + literal, 'g'),
  ];
  for (const file of sourceFiles(SRC)) {
    if (file.includes(`${join('common', 'i18n')}`)) continue;
    const text = readFileSync(file, 'utf8');
    const isDto = file.endsWith('.dto.ts');
    patterns.forEach((pattern, index) => {
      if (index === 2 && !isDto) return;
      for (const match of text.matchAll(pattern))
        found.add(match[2].replace(/\$\{[^}]*\}/g, '7'));
    });
  }
  return [...found];
}

describe('API error messages', () => {
  const messages = thrownMessages();

  it('finds the thrown messages', () => {
    expect(messages).toEqual(
      expect.arrayContaining([
        'Order not found',
        'Product with id:7 not found!',
      ]),
    );
  });

  it.each(['tk', 'ru'] as const)(
    'has a %s translation for every thrown message',
    (locale) => {
      const missing = messages.filter(
        (message) => findTranslation(message, locale) === null,
      );
      expect(missing).toEqual([]);
    },
  );

  it('translates templates and validation messages', () => {
    expect(findTranslation('Category with id:4 not found!', 'ru')).toBe(
      'Категория с id 4 не найдена.',
    );
    expect(
      findTranslation(
        'fullName must be longer than or equal to 5 characters',
        'tk',
      ),
    ).toBe('Doly at azyndan 5 belgiden ybarat bolmaly.');
    expect(findTranslation('variants.0.ml must not be less than 1', 'ru')).toBe(
      'Поле «Объём (мл)» должно быть не меньше 1.',
    );
    expect(findTranslation('nameTk must be a string', 'ru')).toBe(
      'Поле «Название (TM)» должно быть строкой.',
    );
  });

  it('keeps English as is and never leaves tk/ru callers with English', () => {
    expect(translateMessage('Order not found', 'en', 404)).toBe(
      'Order not found',
    );
    expect(translateMessage('Something new and unlisted', 'tk', 404)).toBe(
      'Tapylmady.',
    );
    expect(translateMessage('Something new and unlisted', 'ru', 500)).toBe(
      'Что-то пошло не так на нашей стороне. Попробуйте снова.',
    );
  });

  it('reads the language from Accept-Language', () => {
    expect(resolveLocale('tk')).toBe('tk');
    expect(resolveLocale('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(resolveLocale('de-DE')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
  });
});
