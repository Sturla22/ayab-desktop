// Only application-owned strings are keys. Substitute values in a single pass so
// a project title, yarn name or note can itself contain braces or dollar signs.
export type Messages = Record<string, string>
let translations: Messages = {}

export function setMessages(messages: Messages) {
  translations = messages
}

export function msg(source: string, ...values: unknown[]) {
  const translated = Object.hasOwn(translations, source) ? translations[source] : source
  return values.length
    ? translated.replace(/\{(\d+)\}/g, (_, index) => String(values[index]))
    : translated
}
