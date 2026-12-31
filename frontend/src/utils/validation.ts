// Flexible phone validation: allows +, spaces, dashes, parentheses; checks 7–15 digits
export const phoneRegex = /^(?=(?:\D*\d){7,15}\D*$)[\d\s+\-()]+$/;
export const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validateField = (value: string, rules: { required?: boolean, regex?: RegExp, min?: number, max?: number }): string | null => {
  if (rules.required && !value.trim()) return 'This field is required.';
  if (rules.regex && !rules.regex.test(value)) return 'Invalid format.';
  if (rules.min && value.trim().length < rules.min) return `Minimum length is ${rules.min}.`;
  if (rules.max && value.trim().length > rules.max) return `Maximum length is ${rules.max}.`;
  return null;
};
