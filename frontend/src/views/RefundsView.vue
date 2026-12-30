<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import {
  approveAdminRefund,
  approveOrganizerRefund,
  fetchAdminRefunds,
  fetchOrganizerRefunds,
  rejectAdminRefund,
  rejectOrganizerRefund,
} from '../api/organizer'
import { REFUND_STATUS_TAG, REFUND_STATUS_TEXT, formatDateTime } from '../utils/format'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const isAdmin = computed(() => auth.user?.roles?.includes('ADMIN'))
const loading = ref(false)
const list = ref([])
const statusFilter = ref('PENDING')
const actingId = ref(null)

const FILTERS = [
  { label: '待审核', value: 'PENDING' },
  { label: '已通过', value: 'APPROVED' },
  { label: '已驳回', value: 'REJECTED' },
  { label: '全部', value: '' },
]

async function load() {
  loading.value = true
  try {
    list.value = isAdmin.value
      ? await fetchAdminRefunds(statusFilter.value)
      : await fetchOrganizerRefunds(statusFilter.value)
  } catch {
    // 错误提示由拦截器处理
  } finally {
    loading.value = false
  }
}

async function onApprove(row) {
  try {
    await ElMessageBox.confirm(`确认通过退款申请 #${row.id}（订单 ${row.orderId}）？票将作废、库存 +1。`, '通过退款', {
      type: 'warning',
    })
  } catch {
    return
  }
  actingId.value = row.id
  try {
    if (isAdmin.value) await approveAdminRefund(row.id)
    else await approveOrganizerRefund(row.id)
    ElMessage.success('已通过')
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    actingId.value = null
  }
}

async function onReject(row) {
  try {
    await ElMessageBox.confirm(`确认驳回退款申请 #${row.id}（订单 ${row.orderId}）？订单仍为已支付。`, '驳回退款', {
      type: 'warning',
    })
  } catch {
    return
  }
  actingId.value = row.id
  try {
    if (isAdmin.value) await rejectAdminRefund(row.id)
    else await rejectOrganizerRefund(row.id)
    ElMessage.success('已驳回')
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    actingId.value = null
  }
}

onMounted(async () => {
  if (!auth.user) {
    try {
      await auth.loadMe()
    } catch {
      // 拦截器已处理
    }
  }
  await load()
})
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <div class="head">
          <h2>退款审核{{ isAdmin ? '（管理员）' : '（主办方）' }}</h2>
          <el-radio-group v-model="statusFilter" @change="load">
            <el-radio-button v-for="f in FILTERS" :key="f.value" :value="f.value">
              {{ f.label }}
            </el-radio-button>
          </el-radio-group>
        </div>

        <el-table v-loading="loading" :data="list" empty-text="暂无退款申请">
          <el-table-column prop="id" label="申请ID" width="80" />
          <el-table-column prop="orderId" label="订单ID" width="90" />
          <el-table-column prop="activityId" label="活动ID" width="90" />
          <el-table-column prop="userId" label="学生ID" width="90" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="REFUND_STATUS_TAG[row.status]" effect="light">
                {{ REFUND_STATUS_TEXT[row.status] || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="申请时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="审核人" width="90">
            <template #default="{ row }">{{ row.reviewedBy ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="审核时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.reviewedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="140">
            <template #default="{ row }">
              <template v-if="row.status === 'PENDING'">
                <el-button link type="success" :loading="actingId === row.id" @click="onApprove(row)">通过</el-button>
                <el-button link type="danger" :loading="actingId === row.id" @click="onReject(row)">驳回</el-button>
              </template>
              <span v-else class="sub">-</span>
            </template>
          </el-table-column>
        </el-table>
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
  width: min(1120px, 100%);
  padding: 28px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

h2 {
  margin: 0;
  font-size: 20px;
}

.sub {
  color: #94a3b8;
  font-size: 12px;
}
</style>
