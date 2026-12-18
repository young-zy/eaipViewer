import { createRouter, createWebHashHistory } from 'vue-router'
import App from '@/App.vue'
import { sections } from '@/store/catalog.js'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/AMDT' },
    ...Object.keys(sections).map(name => ({ name, path: `/${name}/:id?`, component: App })),
    { path: '/:pathMatch(.*)*', name: 'NotFound', redirect: '/AMDT' },
  ],
})
