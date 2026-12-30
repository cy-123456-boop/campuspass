<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppHeader from '../components/AppHeader.vue'
import { fetchPublicActivities } from '../api/activity'
import { formatDateTime } from '../utils/format'

const router = useRouter()
const keyword = ref('')
const loading = ref(false)
const list = ref([])
const pagination = reactive({ page: 1, size: 5, total: 0 })

async function load() {
  loading.value = true
  try {
    const data = await fetchPublicActivities({
      page: pagination.page,
      size: pagination.size,
      keyword: keyword.value.trim() || undefined,
    })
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

onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <h2>校园活动</h2>

        <div class="toolbar">
          <el-input
            v-model="keyword"
            class="search"
            placeholder="按标题搜索活动"
            clearable
            @keyup.enter="onSearch"
          />
          <el-button type="primary" @click="onSearch">搜索</el-button>
        </div>

        <el-table
          v-loading="loading"
          :data="list"
          empty-text="暂无活动"
          row-class-name="clickable-row"
          @row-click="(row) => router.push({ name: 'activity-detail', params: { id: row.id } })"
        >
          <el-table-column prop="title" label="标题" min-width="180" />
          <el-table-column prop="location" label="地点" min-width="140" />
          <el-table-column label="开始时间" width="160">
            <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
          </el-table-column>
          <el-table-column label="结束时间" width="160">
            <template #default="{ row }">{{ formatDateTime(row.endTime) }}</template>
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
  width: min(920px, 100%);
  padding: 28px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

h2 {
  margin: 0 0 20px;
  font-size: 20px;
}

.toolbar {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}

.search {
  width: 320px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

:deep(.clickable-row) {
  cursor: pointer;
}
</style>
