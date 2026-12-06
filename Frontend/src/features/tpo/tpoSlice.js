import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import axios from 'axios';

const API_URL = `${import.meta.env.VITE_API_URL}/tpo/`;
const api = axios.create({ baseURL: API_URL, withCredentials: true });

api.interceptors.request.use((request) => {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  if (user?.token) request.headers.Authorization = `Bearer ${user.token}`;
  return request;
});

api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.status === 401) {
    localStorage.removeItem('user');
    window.location.assign('/login');
  }
  return Promise.reject(error);
});

const rejectMessage = (error, thunkAPI) => thunkAPI.rejectWithValue(
  error.response?.data?.message || error.message || 'The request failed.'
);

export const fetchTpoOverview = createAsyncThunk('tpo/overview', async (_, thunkAPI) => {
  try { return (await api.get('overview')).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoReadiness = createAsyncThunk('tpo/readiness', async (_, thunkAPI) => {
  try { return (await api.get('readiness')).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoDepartments = createAsyncThunk('tpo/departments', async (_, thunkAPI) => {
  try { return (await api.get('departments')).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoSkills = createAsyncThunk('tpo/skills', async (department = '', thunkAPI) => {
  try { return (await api.get('skills', { params: department ? { department } : {} })).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoInsights = createAsyncThunk('tpo/insights', async ({ department = '', refresh = false } = {}, thunkAPI) => {
  try {
    return (await api.get('skills/insights', { params: { ...(department ? { department } : {}), ...(refresh ? { refresh: 'true' } : {}) } })).data;
  } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoStudents = createAsyncThunk('tpo/students', async (params = {}, thunkAPI) => {
  try { return (await api.get('students', { params })).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoStudent = createAsyncThunk('tpo/student', async (id, thunkAPI) => {
  try { return (await api.get(`students/${id}`)).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoSessions = createAsyncThunk('tpo/sessions', async (params = {}, thunkAPI) => {
  try { return (await api.get('sessions', { params })).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const fetchTpoSession = createAsyncThunk('tpo/session', async (id, thunkAPI) => {
  try { return (await api.get(`sessions/${id}`)).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const deleteTpoStudent = createAsyncThunk('tpo/deleteStudent', async (id, thunkAPI) => {
  try { return (await api.delete(`students/${id}`)).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});
export const deleteTpoSession = createAsyncThunk('tpo/deleteSession', async (id, thunkAPI) => {
  try { return (await api.delete(`sessions/${id}`)).data; } catch (error) { return rejectMessage(error, thunkAPI); }
});

const initialState = {
  overview: null,
  readiness: null,
  departments: null,
  skills: null,
  insights: null,
  students: [],
  studentPage: 1,
  studentTotal: 0,
  studentTotalPages: 1,
  studentDetail: null,
  sessions: [],
  sessionDetail: null,
  loading: {},
  errors: {},
};

const tpoSlice = createSlice({
  name: 'tpo',
  initialState,
  reducers: {
    clearTpoError(state, action) { delete state.errors[action.payload]; },
  },
  extraReducers(builder) {
    const bind = (thunk, key, field, pick = (payload) => payload) => {
      builder.addCase(thunk.pending, (state) => { state.loading[key] = true; delete state.errors[key]; });
      builder.addCase(thunk.fulfilled, (state, action) => { state.loading[key] = false; state[field] = pick(action.payload); });
      builder.addCase(thunk.rejected, (state, action) => { state.loading[key] = false; state.errors[key] = action.payload || action.error.message; });
    };
    bind(fetchTpoOverview, 'overview', 'overview');
    bind(fetchTpoReadiness, 'readiness', 'readiness');
    bind(fetchTpoDepartments, 'departments', 'departments');
    bind(fetchTpoSkills, 'skills', 'skills');
    bind(fetchTpoInsights, 'insights', 'insights');
    builder.addCase(fetchTpoStudents.pending, (state) => { state.loading.students = true; delete state.errors.students; });
    builder.addCase(fetchTpoStudents.fulfilled, (state, action) => {
      state.loading.students = false;
      state.students = action.payload.students;
      state.studentPage = action.payload.page;
      state.studentTotal = action.payload.total;
      state.studentTotalPages = action.payload.totalPages;
    });
    builder.addCase(fetchTpoStudents.rejected, (state, action) => { state.loading.students = false; state.errors.students = action.payload || action.error.message; });
    bind(fetchTpoStudent, 'student', 'studentDetail');
    bind(fetchTpoSessions, 'sessions', 'sessions', (payload) => payload.sessions);
    bind(fetchTpoSession, 'session', 'sessionDetail');
    builder.addCase(deleteTpoStudent.pending, (state) => { state.loading.deleteStudent = true; delete state.errors.deleteStudent; });
    builder.addCase(deleteTpoStudent.fulfilled, (state) => { state.loading.deleteStudent = false; state.studentDetail = null; });
    builder.addCase(deleteTpoStudent.rejected, (state, action) => { state.loading.deleteStudent = false; state.errors.deleteStudent = action.payload || action.error.message; });
    builder.addCase(deleteTpoSession.pending, (state) => { state.loading.deleteSession = true; delete state.errors.deleteSession; });
    builder.addCase(deleteTpoSession.fulfilled, (state) => { state.loading.deleteSession = false; });
    builder.addCase(deleteTpoSession.rejected, (state, action) => { state.loading.deleteSession = false; state.errors.deleteSession = action.payload || action.error.message; });
  },
});

export const { clearTpoError } = tpoSlice.actions;
export default tpoSlice.reducer;
