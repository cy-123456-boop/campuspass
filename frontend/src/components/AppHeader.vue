<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

const isAdmin = computed(() => auth.user?.roles?.includes('ADMIN'))
const isOrganizer = computed(() => auth.user?.roles?.includes('ORGANIZER'))
const isStudent = computed(() => auth.user?.roles?.includes('STUDENT'))

async function onLogout() {
  await auth.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <header class="topbar">
    <router-link class="brand" to="/">
      <span class="brand-mark">C</span>
      <span>CampusPass</span>
    </router-link>

    <nav class="nav">
      <router-link class="nav-link" to="/">活动列表</router-link>
      <router-link v-if="isStudent" class="nav-link" to="/my/orders">我的订单</router-link>
      <router-link v-if="isStudent" class="nav-link" to="/my/activities">我的活动</router-link>
      <router-link v-if="isOrganizer" class="nav-link" to="/organizer">我的活动管理</router-link>
      <router-link v-if="isOrganizer" class="nav-link" to="/organizer/checkin">核销台</router-link>
      <router-link v-if="isOrganizer" class="nav-link" to="/organizer/refunds">退款审核</router-link>
      <router-link v-if="isAdmin" class="nav-link" to="/admin/activities">活动审核</router-link>
      <router-link v-if="isAdmin" class="nav-link" to="/admin/refunds">退款审核</router-link>
    </nav>

    <div class="user">
      <template v-if="auth.isLoggedIn && auth.user">
        <span class="who">
          <span class="who-name">{{ auth.user.nickname }}</span>
          <span class="role-pill">{{ auth.user.roles.join(' / ') }}</span>
        </span>
        <el-button text @click="onLogout">退出登录</el-button>
      </template>
      <el-button v-else text type="primary" @click="router.push({ name: 'login' })">
        登录
      </el-button>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  height: 58px;
  padding: 0 28px;
  display: flex;
  align-items: center;
  gap: 28px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid #e6ebf3;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  letter-spacing: 0.4px;
  color: #1e293b;
  text-decoration: none;
  font-size: 16px;
}

.brand-mark {
  width: 26px;
  height: 26px;
  display: inline-grid;
  place-items: center;
  border-radius: 8px;
  background: linear-gradient(135deg, #3b5bdb, #5c7cfa);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  box-shadow: 0 4px 10px rgba(59, 91, 219, 0.28);
}

.nav {
  display: flex;
  gap: 6px;
  flex: 1;
}

.nav-link {
  padding: 6px 12px;
  border-radius: 8px;
  color: #64748b;
  font-size: 14px;
  text-decoration: none;
  transition: background-color 0.15s, color 0.15s;
}

.nav-link:hover {
  color: #334155;
  background: #f1f5f9;
}

.nav-link.router-link-active {
  color: #3b5bdb;
  background: #edf1fd;
  font-weight: 600;
}

.user {
  display: flex;
  align-items: center;
  gap: 8px;
}

.who {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #475569;
  font-size: 13px;
}

.who-name {
  font-weight: 500;
}

.role-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: #edf1fd;
  color: #3b5bdb;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.3px;
}
</style>
