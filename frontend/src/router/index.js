import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '../views/LoginView.vue'
import ActivitiesView from '../views/ActivitiesView.vue'
import ActivityDetailView from '../views/ActivityDetailView.vue'
import OrganizerActivitiesView from '../views/OrganizerActivitiesView.vue'
import OrganizerCheckinView from '../views/OrganizerCheckinView.vue'
import RefundsView from '../views/RefundsView.vue'
import AdminReviewView from '../views/AdminReviewView.vue'
import MyOrdersView from '../views/MyOrdersView.vue'
import MyActivitiesView from '../views/MyActivitiesView.vue'
import { useAuthStore } from '../stores/auth'
import { homeRoute } from '../utils/format'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'activities', component: ActivitiesView },
    { path: '/activities/:id', name: 'activity-detail', component: ActivityDetailView },
    {
      path: '/my/orders',
      name: 'my-orders',
      component: MyOrdersView,
      meta: { requiresAuth: true, roles: ['STUDENT'] },
    },
    {
      path: '/my/activities',
      name: 'my-activities',
      component: MyActivitiesView,
      meta: { requiresAuth: true, roles: ['STUDENT'] },
    },
    {
      path: '/organizer',
      name: 'organizer-activities',
      component: OrganizerActivitiesView,
      meta: { requiresAuth: true, roles: ['ORGANIZER'] },
    },
    {
      path: '/organizer/checkin',
      name: 'organizer-checkin',
      component: OrganizerCheckinView,
      meta: { requiresAuth: true, roles: ['ORGANIZER'] },
    },
    {
      path: '/organizer/refunds',
      name: 'organizer-refunds',
      component: RefundsView,
      meta: { requiresAuth: true, roles: ['ORGANIZER'] },
    },
    {
      path: '/admin/activities',
      name: 'admin-activities',
      component: AdminReviewView,
      meta: { requiresAuth: true, roles: ['ADMIN'] },
    },
    {
      path: '/admin/refunds',
      name: 'admin-refunds',
      component: RefundsView,
      meta: { requiresAuth: true, roles: ['ADMIN'] },
    },
    { path: '/login', name: 'login', component: LoginView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (auth.token && !auth.user) {
    try {
      await auth.loadMe()
    } catch {
      auth.clearLocal()
    }
  }
  if (to.meta.requiresAuth && !auth.token) {
    return { name: 'login' }
  }
  if (to.meta.roles && !to.meta.roles.some((r) => auth.user?.roles?.includes(r))) {
    return { name: homeRoute(auth.user) }
  }
  if (to.name === 'login' && auth.token) {
    return { name: homeRoute(auth.user) }
  }
})

export default router
