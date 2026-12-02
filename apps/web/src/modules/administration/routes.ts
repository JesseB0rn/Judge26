import type { RouteRecordRaw } from 'vue-router'

export const administrationRoutes: RouteRecordRaw[] = [
  {
    // D2-01: the Admin tab opens a page, since tabs navigate rather than open menus.
    path: '/admin',
    name: 'admin',
    component: () => import('./views/AdminHomeView.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/admin/users',
    name: 'users',
    component: () => import('./views/UsersView.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/admin/audit',
    name: 'audit-log',
    component: () => import('./views/AuditLogView.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/admin/monitoring',
    name: 'monitoring',
    component: () => import('./views/MonitoringView.vue'),
    meta: { requiresAdmin: true },
  },
]
