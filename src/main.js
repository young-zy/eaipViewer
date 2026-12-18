import './assets/main.css'

import { createApp } from 'vue'
import { RouterView } from 'vue-router'
import { createPinia } from 'pinia'
import {router} from '@/router/index.js'

const pinia = createPinia()

const app = createApp(RouterView);
app.use(pinia);
app.use(router);
app.mount('#app')

document.documentElement.setAttribute('theme-mode', 'dark');
