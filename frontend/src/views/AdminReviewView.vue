<script setup>
import { onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import { approveActivity, fetchAdminActivities, rejectActivity } from '../api/activity'
import { STATUS_TAG, STATUS_TEXT, formatDateTime } from '../utils/format'

const loading = ref(false)
const list = ref([])
const statusFilter = ref('PENDING')

const rejectVisible = ref(false)
const rejectRow = ref(null)
const rejectReason = ref('')
const rejecting = ref(false)

const FILTERS = [
  { label: '待审核', value: 'PENDING' },
  { label: '已通过', value: 'APPROVED' },
  { label: '已驳回', value: 'REJECTED' },
  { label: '全部', value: '' },
]

async function load() {
  loading.value = true
  try {
    list.value = await fetchAdminActivities(statusFilter.value)
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}

async function onApprove(row) {
  try {
    await ElMessageBox.confirm(`确认通过「${row.title}」？通过后会出现在公开列表。`, '审核通过', {
      type: 'success',
    })
  } catch {
    return
  }
  try {
    await approveActivity(row.id)
    ElMessage.success('已通过')
    await load()
  } catch {
    // 错误提示由拦截器处理
  }
}

function openReject(row) {
  rejectRow.value = row
  rejectReason.value = ''
  rejectVisible.value = true
}

async function onReject() {
  if (!rejectReason.value.trim()) {
    ElMessage.warning('请填写驳回原因')
    return
  }
  rejecting.value = true
  try {
    await rejectActivity(rejectRow.value.id, rejectReason.value.trim())
    ElMessage.success('已驳回')
    rejectVisible.value = false
    await load()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    rejecting.value = false
  }
}

function ticketSummary(ticketTypes) {
  return ticketTypes.map((t) => `${t.name} ¥${Number(t.price).toFixed(2)} ×${t.stock}`).join(' / ')
}

watch(statusFilter, load)
onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <div class="head">
          <h2>活动审核</h2>
          <el-radio-group v-model="statusFilter">
            <el-radio-button v-for="f in FILTERS" :key="f.value" :value="f.value">
              {{ f.label }}
            </el-radio-button>
          </el-radio-group>
        </div>

        <el-table v-loading="loading" :data="list" empty-text="没有符合条件的活动">
          <el-table-column prop="id" label="ID" width="60" />
          <el-table-column prop="title" label="标题" min-width="140" />
          <el-table-column prop="organizerId" label="主办方ID" width="90" />
          <el-table-column label="开始时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
          </el-table-column>
          <el-table-column label="票种" min-width="180">
            <template #default="{ row }">{{ ticketSummary(row.ticketTypes) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="STATUS_TAG[row.status]" effect="light">
                {{ STATUS_TEXT[row.status] || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="原因" min-width="120">
            <template #default="{ row }">{{ row.rejectReason || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="130">
            <template #default="{ row }">
              <template v-if="row.status === 'PENDING'">
                <el-button link type="success" @click="onApprove(row)">通过</el-button>
                <el-button link type="danger" @click="openReject(row)">驳回</el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </main>

    <el-dialog v-model="rejectVisible" title="驳回活动" width="460px">
      <p class="reject-tip">活动：{{ rejectRow?.title }}</p>
      <el-input
        v-model="rejectReason"
        type="textarea"
        :rows="3"
        maxlength="200"
        show-word-limit
        placeholder="填写驳回原因（主办方可见）"
      />
      <template #footer>
        <el-button @click="rejectVisible = false">取消</el-button>
        <el-button type="danger" :loading="rejecting" @click="onReject">确认驳回</el-button>
      </template>
    </el-dialog>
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
  width: min(1100px, 100%);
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

.reject-tip {
  margin: 0 0 12px;
  color: #475569;
  font-size: 14px;
}
</style>
