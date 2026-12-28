// One chunk with all messages of this language (see loadLocale in ../index.ts).
export default import.meta.glob('../locales/it/*.json', { eager: true, import: 'default' })
