import http from './http'

export const fetchPublicActivities = (params) => http.get('/activities', { params })
export const fetchPublicActivity = (id) => http.get(`/activities/${id}`)

export const fetchMyActivities = () => http.get('/organizer/activities')
export const createActivity = (data) => http.post('/organizer/activities', data)
export const updateActivity = (id, data) => http.put(`/organizer/activities/${id}`, data)
export const submitActivity = (id) => http.post(`/organizer/activities/${id}/submit`)

export const fetchAdminActivities = (status) =>
  http.get('/admin/activities', { params: status ? { status } : {} })
export const approveActivity = (id) => http.post(`/admin/activities/${id}/approve`)
export const rejectActivity = (id, reason) =>
  http.post(`/admin/activities/${id}/reject`, { reason })
