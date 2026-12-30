<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { homeRoute } from '../utils/format'

const router = useRouter()
const auth = useAuthStore()
const loading = ref(false)
const form = reactive({ username: '', password: '' })

async function onSubmit() {
  if (!form.username.trim() || !form.password) {
    ElMessage.warning('请输入用户名和密码')
    return
  }
  loading.value = true
  try {
    await auth.login(form.username.trim(), form.password)
    ElMessage.success('登录成功')
    router.push({ name: homeRoute(auth.user) })
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="auth-page">
    <div class="auth-card">
      <div class="logo">C</div>
      <h1>CampusPass</h1>
      <p class="subtitle">校园活动预约与电子票务</p>

      <el-form @submit.prevent="onSubmit">
        <el-input
          v-model="form.username"
          size="large"
          placeholder="用户名"
          autocomplete="username"
        />
        <el-input
          v-model="form.password"
          type="password"
          size="large"
          placeholder="密码"
          show-password
          autocomplete="current-password"
          @keyup.enter="onSubmit"
        />
        <el-button
          type="primary"
          size="large"
          class="submit"
          :loading="loading"
          @click="onSubmit"
        >
          登录
        </el-button>
      </el-form>

      <p class="hint">seed 账号：admin / organizer / student，密码 123456</p>

      <router-link class="browse" to="/">先逛逛活动列表（无需登录）→</router-link>
    </div>
  </div>
</template>

<style scoped>
.auth-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(600px 320px at 15% 10%, rgba(99, 125, 241, 0.18), transparent 70%),
    radial-gradient(520px 280px at 85% 95%, rgba(56, 189, 248, 0.16), transparent 70%),
    linear-gradient(135deg, #eef2ff 0%, #f8fafc 55%, #ecfeff 100%);
}

.auth-card {
  width: 360px;
  padding: 40px 36px 28px;
  border-radius: 18px;
  background: #fff;
  border: 1px solid rgba(226, 232, 240, 0.8);
  box-shadow: 0 22px 55px rgba(30, 41, 118, 0.12);
}

.logo {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  margin-bottom: 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, #3b5bdb, #5c7cfa);
  color: #fff;
  font-size: 20px;
  font-weight: 700;
  box-shadow: 0 8px 18px rgba(59, 91, 219, 0.3);
}

h1 {
  margin: 0;
  font-size: 26px;
  letter-spacing: 0.5px;
}

.subtitle {
  margin: 6px 0 28px;
  color: #64748b;
  font-size: 14px;
}

.el-input {
  margin-bottom: 16px;
}

.submit {
  width: 100%;
  margin-top: 4px;
}

.hint {
  margin: 22px 0 0;
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
}

.browse {
  display: block;
  margin-top: 14px;
  text-align: center;
  font-size: 13px;
  color: #3b5bdb;
  text-decoration: none;
}
</style>
