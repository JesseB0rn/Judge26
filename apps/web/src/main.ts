import '@/assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { installErrorHandling } from '@/shared/errorHandling'
import { i18n, loadLocale, locale } from '@/i18n'

const messages = loadLocale(locale.value)
const app = createApp(App)

installErrorHandling(app)
app.use(createPinia())
app.use(i18n)
// Starts loading the first page, at the same time as the messages.
app.use(router)

void messages.then(() => app.mount('#app'))
