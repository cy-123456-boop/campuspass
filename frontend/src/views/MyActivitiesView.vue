<script setup>
import { onMounted, reactive, ref } from 'vue'
import AppHeader from '../components/AppHeader.vue'
import { fetchStudentActivities } from '../api/order'
import {
  GROUP_TAG,
  GROUP_TEXT,
  ORDER_STATUS_TAG,
  ORDER_STATUS_TEXT,
  REFUND_STATUS_TAG,
  REFUND_STATUS_TEXT,
  TICKET_STATUS_TAG,
  TICKET_STATUS_TEXT,
  formatDateTime,
} from '../utils/format'

const loading = ref(false)
const list = ref([])
const filters = reactive({ group: '', dates: [] })
const GROUP_OPTIONS = [
  { label: '全部', value: '' },
  { label: '待参加', value: 'UPCOMING' },
  { label: '已参加', value: 'ATTENDED' },
  { label: '已失效', value: 'EXPIRED' },
]

async function load() {
  loading.value = true
  try {
    const params = {}
    if (filters.group) params.group = filters.group
    if (filters.dates?.length === 2) {
      params.from = filters.dates[0]
      params.to = filters.dates[1]
    }
    list.value = await fetchStudentActivities(params)
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}

function onReset() {
  filters.group = ''
  filters.dates = []
  load()
}

onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <h2>我的活动</h2>

        <div class="toolbar">
          <el-radio-group v-model="filters.group" @change="load">
            <el-radio-button v-for="g in GROUP_OPTIONS" :key="g.value" :value="g.value">
              {{ g.label }}
            </el-radio-button>
          </el-radio-group>
          <el-date-picker
            v-model="filters.dates"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            start-placeholder="活动开始起始日"
            end-placeholder="活动开始结束日"
            @change="load"
          />
          <el-button @click="onReset">重置</el-button>
        </div>

        <el-table v-loading="loading" :data="list" empty-text="暂无活动">
          <el-table-column label="分组" width="90">
            <template #default="{ row }">
              <el-tag :type="GROUP_TAG[row.group]" effect="light">{{ GROUP_TEXT[row.group] || row.group }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="活动" min-width="180">
            <template #default="{ row }">
              <div class="title">{{ row.title }}</div>
              <div class="sub">{{ row.location }}</div>
            </template>
          </el-table-column>
          <el-table-column label="活动时间" width="230">
            <template #default="{ row }">
              {{ formatDateTime(row.startTime) }} ~ {{ formatDateTime(row.endTime) }}
            </template>
          </el-table-column>
          <el-table-column label="票种 / 票码" min-width="200">
            <template #default="{ row }">
              <div>{{ row.ticketTypeName || '-' }}</div>
              <div class="code">{{ row.ticketCode }}</div>
            </template>
          </el-table-column>
          <el-table-column label="票状态" width="90">
            <template #default="{ row }">
              <el-tag :type="TICKET_STATUS_TAG[row.ticketStatus]" effect="light" size="small">
                {{ TICKET_STATUS_TEXT[row.ticketStatus] || row.ticketStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="订单状态" width="90">
            <template #default="{ row }">
              <el-tag :type="ORDER_STATUS_TAG[row.orderStatus]" effect="light" size="small">
                {{ ORDER_STATUS_TEXT[row.orderStatus] || row.orderStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="退款" width="90">
            <template #default="{ row }">
              <el-tag v-if="row.refundStatus" :type="REFUND_STATUS_TAG[row.refundStatus]" effect="light" size="small">
                {{ REFUND_STATUS_TEXT[row.refundStatus] || row.refundStatus }}
              </el-tag>
              <span v-else class="sub">-</span>
            </template>
          </el-table-column>
          <el-table-column label="核销时间" width="140">
            <template #default="{ row }">{{ row.checkedAt ? formatDateTime(row.checkedAt) : '-' }}</template>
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
  width: min(1180px, 100%);
  padding: 28px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

h2 {
  margin: 0 0 18px;
  font-size: 20px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.title {
  font-size: 14px;
}

.sub {
  color: #94a3b8;
  font-size: 12px;
}

.code {
  font-family: Consolas, monospace;
  font-size: 12px;
  color: #334155;
  word-break: break-all;
}
</style>
