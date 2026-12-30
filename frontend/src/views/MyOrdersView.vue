<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import { applyRefund, cancelOrder, fetchMyOrders, payOrder } from '../api/order'
import {
  ORDER_STATUS_TAG,
  ORDER_STATUS_TEXT,
  TICKET_STATUS_TAG,
  TICKET_STATUS_TEXT,
  REFUND_STATUS_TAG,
  REFUND_STATUS_TEXT,
  formatDateTime,
} from '../utils/format'

const loading = ref(false)
const list = ref([])
const filters = reactive({ status: '', dates: [] })
const pagination = reactive({ page: 1, size: 10, total: 0 })
const actingId = ref(null)

const STATUS_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '待支付', value: 'PENDING_PAY' },
  { label: '已支付', value: 'PAID' },
  { label: '已取消', value: 'CANCELLED' },
  { label: '已退款', value: 'REFUNDED' },
]

function genKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function load() {
  loading.value = true
  try {
    const params = { page: pagination.page, size: pagination.size }
    if (filters.status) params.status = filters.status
    if (filters.dates?.length === 2) {
      params.from = filters.dates[0]
      params.to = filters.dates[1]
    }
    const data = await fetchMyOrders(params)
    list.value = data.items
    pagination.total = data.total
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}

function onSearch() {
  pagination.page = 1
  load()
}

function onReset() {
  filters.status = ''
  filters.dates = []
  pagination.page = 1
  load()
}

async function onPay(row) {
  actingId.value = row.id
  try {
    const paid = await payOrder(row.id, genKey('pay'))
    ElMessage.success(`支付成功，票码：${paid.ticketCode}`)
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    actingId.value = null
  }
}

async function onCancel(row) {
  try {
    await ElMessageBox.confirm(`确认取消订单 ${row.orderNo}？库存会回补。`, '取消订单', {
      type: 'warning',
    })
  } catch {
    return
  }
  actingId.value = row.id
  try {
    await cancelOrder(row.id)
    ElMessage.success('已取消')
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    actingId.value = null
  }
}

async function onRefund(row) {
  try {
    await ElMessageBox.confirm(`确认为「${row.activityTitle}」申请退款？活动开始前 24 小时截止。`, '申请退款', {
      type: 'warning',
    })
  } catch {
    return
  }
  actingId.value = row.id
  try {
    await applyRefund(row.id)
    ElMessage.success('退款申请已提交，等待审核')
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    actingId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <h2>我的订单</h2>

        <div class="toolbar">
          <el-select v-model="filters.status" style="width: 140px" @change="onSearch">
            <el-option v-for="o in STATUS_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
          <el-date-picker
            v-model="filters.dates"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            start-placeholder="创建起始日"
            end-placeholder="创建结束日"
            @change="onSearch"
          />
          <el-button type="primary" @click="onSearch">查询</el-button>
          <el-button @click="onReset">重置</el-button>
        </div>

        <el-table v-loading="loading" :data="list" empty-text="暂无订单">
          <el-table-column label="活动" min-width="190">
            <template #default="{ row }">
              <div class="title">{{ row.activityTitle || '-' }}</div>
              <div class="sub">{{ row.activityLocation }} · {{ formatDateTime(row.activityStartTime) }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="ticketTypeName" label="票种" width="90" />
          <el-table-column label="金额" width="90">
            <template #default="{ row }">¥{{ Number(row.amount).toFixed(2) }}</template>
          </el-table-column>
          <el-table-column label="订单状态" width="100">
            <template #default="{ row }">
              <el-tag :type="ORDER_STATUS_TAG[row.status]" effect="light">
                {{ ORDER_STATUS_TEXT[row.status] || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="票码 / 票状态" min-width="210">
            <template #default="{ row }">
              <template v-if="row.ticketCode">
                <div class="code">{{ row.ticketCode }}</div>
                <el-tag :type="TICKET_STATUS_TAG[row.ticketStatus]" effect="light" size="small">
                  {{ TICKET_STATUS_TEXT[row.ticketStatus] || row.ticketStatus }}
                </el-tag>
              </template>
              <span v-else class="sub">未出票</span>
            </template>
          </el-table-column>
          <el-table-column label="退款" width="100">
            <template #default="{ row }">
              <el-tag v-if="row.refundStatus" :type="REFUND_STATUS_TAG[row.refundStatus]" effect="light" size="small">
                {{ REFUND_STATUS_TEXT[row.refundStatus] || row.refundStatus }}
              </el-tag>
              <span v-else class="sub">-</span>
            </template>
          </el-table-column>
          <el-table-column label="下单时间" width="140">
            <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="170">
            <template #default="{ row }">
              <template v-if="row.status === 'PENDING_PAY'">
                <el-button link type="primary" :loading="actingId === row.id" @click="onPay(row)">支付</el-button>
                <el-button link type="danger" :loading="actingId === row.id" @click="onCancel(row)">取消</el-button>
              </template>
              <template v-else-if="row.status === 'PAID'">
                <el-button
                  v-if="row.ticketStatus === 'VALID' && !row.refundRequestId"
                  link
                  type="warning"
                  :loading="actingId === row.id"
                  @click="onRefund(row)"
                >
                  申请退款
                </el-button>
                <span v-else-if="row.ticketStatus === 'USED'" class="sub">已核销</span>
                <span v-else-if="row.refundStatus === 'PENDING'" class="sub">退款审核中</span>
                <span v-else class="sub">已申请过退款</span>
              </template>
              <span v-else class="sub">-</span>
            </template>
          </el-table-column>
        </el-table>

        <div class="pager">
          <el-pagination
            v-model:current-page="pagination.page"
            background
            layout="total, prev, pager, next"
            :page-size="pagination.size"
            :total="pagination.total"
            @current-change="load"
          />
        </div>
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
  gap: 10px;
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
  margin-bottom: 4px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
</style>
