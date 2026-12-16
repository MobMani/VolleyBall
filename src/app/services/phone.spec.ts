import { formatPhone, normalisePhone } from './phone';

describe('normalisePhone', () => {
  it('accepts exactly 10 digits and adds +91', () => {
    expect(normalisePhone('9876543210')).toBe('+919876543210');
    expect(normalisePhone('98765 43210')).toBe('+919876543210');
    expect(normalisePhone('98765-43210')).toBe('+919876543210');
  });

  it('drops a +91, 91 or 0 typed in front', () => {
    expect(normalisePhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalisePhone('919876543210')).toBe('+919876543210');
    expect(normalisePhone('09876543210')).toBe('+919876543210');
  });

  it('refuses anything that is not 10 digits', () => {
    expect(normalisePhone('')).toBeNull();
    expect(normalisePhone('987654321')).toBeNull(); // 9 digits
    expect(normalisePhone('98765432101')).toBeNull(); // 11 digits
    expect(normalisePhone('98765abcde')).toBeNull();
    expect(normalisePhone('+44 7700 900123')).toBeNull();
  });
});

describe('formatPhone', () => {
  it('spaces the number for display', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
  });
});
