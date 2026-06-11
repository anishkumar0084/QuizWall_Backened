/**
 * Simple text sanitization utility for AI-generated content.
 * Removes potentially dangerous HTML/script tags and sanitizes text.
 */

/**
 * Sanitizes text content by removing HTML tags, scripts, and potentially malicious content.
 * Used for AI-generated question text, options, and explanations.
 */
export function sanitizeText(text: string | null | undefined): string {
  if (!text || typeof text !== 'string') {
    return '';
  }

  let sanitized = text;

  // Remove HTML tags
  sanitized = sanitized.replace(/<[^>]*>/g, '');

  // Remove script content (case-insensitive)
  sanitized = sanitized.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

  // Remove style content
  sanitized = sanitized.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  // Remove event handlers (onclick, onerror, etc.)
  sanitized = sanitized.replace(/on\w+\s*=\s*["'][^"']*["']/gi, '');
  sanitized = sanitized.replace(/on\w+\s*=\s*[^\s>]*/gi, '');

  // Remove javascript: and data: protocols
  sanitized = sanitized.replace(/javascript:/gi, '');
  sanitized = sanitized.replace(/data:text\/html/gi, '');

  // Decode common HTML entities that might be double-encoded
  sanitized = sanitized
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&amp;/g, '&');

  // Remove any remaining < or > that could be part of tags
  sanitized = sanitized.replace(/[<>]/g, '');

  // Trim and normalize whitespace
  sanitized = sanitized.trim().replace(/\s+/g, ' ');

  return sanitized;
}

/**
 * Validates that a text field is within acceptable length limits.
 * @param text - The text to validate
 * @param maxLength - Maximum allowed length (default: 2000)
 * @returns Truncated text if necessary
 */
export function validateTextLength(text: string, maxLength = 2000): string {
  if (text.length > maxLength) {
    return text.substring(0, maxLength);
  }
  return text;
}

/**
 * Comprehensive sanitization for AI-generated questions.
 * Combines HTML removal, XSS prevention, and length validation.
 */
export function sanitizeQuestionContent(content: {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  explanation?: string | null;
}): typeof content {
  return {
    question: validateTextLength(sanitizeText(content.question), 1000),
    option_a: validateTextLength(sanitizeText(content.option_a), 500),
    option_b: validateTextLength(sanitizeText(content.option_b), 500),
    option_c: validateTextLength(sanitizeText(content.option_c), 500),
    option_d: validateTextLength(sanitizeText(content.option_d), 500),
    explanation: content.explanation
      ? validateTextLength(sanitizeText(content.explanation), 2000)
      : null,
  };
}
