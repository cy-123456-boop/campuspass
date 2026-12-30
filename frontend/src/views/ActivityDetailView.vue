<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import { fetchPublicActivity } from '../api/activity'
import { createOrder, payOrder } from '../api/order'
import { useAuthStore } from '../stores/auth'
import { formatDateTime } from '../utils/format'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const loading = ref(true)
const activity = ref(null)
const orderingTypeId = ref(null)
const isStudent = computed(() => auth.user?.roles?.includes('STUDENT'))

function genKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function load() {
  loading.value = true
  try {
    activity.value = await fetchPublicActivity(route.params.id)
  } catch {
    activity.value = null
  } finally {
    loading.value = false
  }
}

async function onGrab(row) {
  if (!auth.isLoggedIn) {
    ElMessage.warning('请先使用学生账号登录')
    router.push({ name: 'login' })
    return
  }
  if (!isStudent.value) {
    ElMessage.warning('只有学生账号可以报名')
    return
  }
  orderingTypeId.value = row.id
  try {
    const order = await createOrder(row.id, genKey('create'))
    let goPay = true
    try {
      await ElMessageBox.confirm(
        `已下单（订单号 ${order.orderNo}），金额 ¥${Number(order.amount).toFixed(2)}，是否立即支付？`,
        '下单成功',
        { confirmButtonText: '立即支付', cancelButtonText: '稍后在“我的订单”支付', type: 'success' },
      )
    } catch {
      goPay = false
    }
    if (!goPay) {
      ElMessage.info('订单已保留，请在“我的订单”中支付')
      await load()
      router.push({ name: 'my-orders' })
      return
    }
    const paid = await payOrder(order.id, genKey('pay'))
    ElMessage.success(`支付成功，票码：${paid.ticketCode}`)
    await load()
    router.push({ name: 'my-orders' })
  } catch {
    await load()
  } finally {
    orderingTypeId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card" v-loading="loading">
        <el-button text class="back" @click="router.push({ name: 'activities' })">
          ← 返回列表
        </el-button>

        <el-empty v-if="!loading && !activity" description="活动不存在或暂不可见" />

        <template v-else-if="activity">
          <h2>{{ activity.title }}</h2>
          <p class="meta">地点：{{ activity.location }}</p>
          <p class="meta">
            时间：{{ formatDateTime(activity.startTime) }} ~ {{ formatDateTime(activity.endTime) }}
          </p>
          <p class="desc">{{ activity.description || '暂无简介' }}</p>

          <h3>票种</h3>
          <el-table :data="activity.ticketTypes" empty-text="暂无票种">
            <el-table-column prop="name" label="票种" min-width="140" />
            <el-table-column label="价格" width="110">
              <template #default="{ row }">¥{{ Number(row.price).toFixed(2) }}</template>
            </el-table-column>
            <el-table-column prop="stock" label="库存" width="90" />
            <el-table-column prop="remaining" label="余量" width="90" />
            <el-table-column label="操作" width="120">
              <template #default="{ row }">
                <el-button
                  type="primary"
                  size="small"
                  :loading="orderingTypeId === row.id"
                  :disabled="row.remaining <= 0"
                  @click="onGrab(row)"
                >
                  {{ row.remaining > 0 ? '抢票' : '已售罄' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <p v-if="!isStudent" class="hint">学生账号登录后可在这里抢票、支付。</p>
        </template>
      </div>
    </main>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.content {
  flex: 1;
  padding: 36px 28px;
  display: flex;
  justify-content: center;
}

.card {
  width: min(820px, 100%);
  min-height: 200px;
  padding: 24px 32px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

.back {
  margin-bottom: 8px;
  padding-left: 0;
}

h2 {
  margin: 0 0 14px;
  font-size: 22px;
}

.meta {
  margin: 0 0 6px;
  color: #475569;
  font-size: 14px;
}

.desc {
  margin: 16px 0 22px;
  padding: 14px 16px;
  border-radius: 10px;
  background: #f8fafc;
  color: #334155;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
}

h3 {
  margin: 0 0 12px;
  font-size: 16px;
}

.hint {
  margin: 12px 0 0;
  color: #94a3b8;
  font-size: 13px;
}
</style>
