import {createSlice,createAsyncThunk} from '@reduxjs/toolkit'
import axios from 'axios'

axios.interceptors.response.use((response) => response, (error) => {
    const requestUrl = error.config?.url || '';
    const isCredentialAttempt = /\/users\/(login|register|tpo-login)(\?|$)/.test(requestUrl);
    if (error.response?.status === 401 && !isCredentialAttempt && localStorage.getItem('user')) {
        localStorage.removeItem('user');
        window.location.assign('/login');
    }
    return Promise.reject(error);
});

// API URL for user-related endpoints
const API_URL=`${import.meta.env.VITE_API_URL}/users/`;

const user=JSON.parse(localStorage.getItem('user'));    

// Initial state for authentication
const initialState={
    user:user ? user : null,
    isError:false,
    isSuccess:false,
    isLoading:false,
    isProfileLoading: false,
    message:''
}

// Async thunk for user registration
export const register=createAsyncThunk('auth/register',async(userData,thunkAPI)=>{
    try {
        const response = await axios.post(`${API_URL}register`, userData, { withCredentials: true });
        let registeredUser = response.data;
        if (userData.cgpa !== undefined && registeredUser?.token) {
            try {
                const profileResponse = await axios.put(`${API_URL}profile`, { cgpa: userData.cgpa }, {
                    headers: { Authorization: `Bearer ${registeredUser.token}` },
                    withCredentials: true,
                });
                registeredUser = profileResponse.data;
            } catch {
                // Account creation remains successful if saving the optional CGPA fails.
            }
        }
        if (registeredUser) {
            localStorage.setItem('user', JSON.stringify(registeredUser));
        }
        return registeredUser;
    } catch (error) {
        const message=(error.response && error.response.data && error.response.data.message) || error.message || error.toString();
        return thunkAPI.rejectWithValue(message)
    }
})

// Async thunk for user login
export const login=createAsyncThunk('auth/login',async(userData,thunkAPI)=>{
    try {
        const response =await axios.post(`${API_URL}login`,userData, { withCredentials: true });
        if(response.data){
            localStorage.setItem('user',JSON.stringify(response.data))
        }
        return response.data
    } catch (error) {
        const message=(error.response && error.response.data && error.response.data.message) || error.message || error.toString();
        return thunkAPI.rejectWithValue(message)
    }
})

export const tpoLogin=createAsyncThunk('auth/tpoLogin',async(userData,thunkAPI)=>{
    try {
        const response =await axios.post(`${API_URL}tpo-login`,userData, { withCredentials: true });
        if(response.data){
            localStorage.setItem('user',JSON.stringify(response.data))
        }
        return response.data
    } catch (error) {
        const message=(error.response && error.response.data && error.response.data.message) || error.message || error.toString();
        return thunkAPI.rejectWithValue(message)
    }
})

// Async thunk for user logout
export const logout=createAsyncThunk('auth/logout',async()=>{
    localStorage.removeItem('user');
})

export const updateProfile=createAsyncThunk('auth/update',async(userData,thunkAPI)=>{
    try{
        const token = thunkAPI.getState().auth.user.token;
       const config={
           headers:{
               Authorization:`Bearer ${token}`
           },
              withCredentials: true
       }
       const response=await axios.put(`${API_URL}profile`,userData,config);
       return response.data;
       }catch(error){
        const message=(error.response && error.response.data && error.response.data.message) || error.message || error.toString();
        return thunkAPI.rejectWithValue(message)
       }
    
})

// Create the authentication slice with reducers and extra reducers for handling async actions
export const authSlice=createSlice({
    name:'auth',
    initialState,
    reducers:{
        reset:(state)=>{
            state.isLoading=false;
            state.isSuccess=false;
            state.isError=false;
            state.message='';
        }
    },
    extraReducers:(builder)=>{
        builder
        .addCase(register.pending,(state)=>{
            state.isLoading=true;
            state.isError=false;
            state.message='';
        })
        .addCase(register.fulfilled,(state,action)=>{
            state.isLoading=false;
            state.isSuccess=true;
            state.user=action.payload;
        })
        .addCase(register.rejected,(state,action)=>{
            state.isLoading=false;
            state.isError=true;
            state.message=action.payload;
            state.user=null;
        })
        .addCase(login.pending,(state)=>{
            state.isLoading=true;
            state.isError=false;
            state.message='';
        })
        .addCase(login.fulfilled,(state,action)=>{
            state.isLoading=false;
            state.isSuccess=true;
            state.user=action.payload;
        })
        .addCase(login.rejected,(state,action)=>{
            state.isLoading=false;
            state.isError=true;
            state.message=action.payload;
            state.user=null;
        })
        .addCase(tpoLogin.pending,(state)=>{
            state.isLoading=true;
            state.isError=false;
            state.message='';
        })
        .addCase(tpoLogin.fulfilled,(state,action)=>{
            state.isLoading=false;
            state.isSuccess=true;
            state.user=action.payload;
        })
        .addCase(tpoLogin.rejected,(state,action)=>{
            state.isLoading=false;
            state.isError=true;
            state.message=action.payload;
            state.user=null;
        })
          .addCase(logout.fulfilled,(state)=>{
            state.user=null;
        })
        .addCase(updateProfile.pending,(state)=>{
            state.isProfileLoading = true
        })
        .addCase(updateProfile.fulfilled,(state,action)=>{
            state.isProfileLoading = false
            state.isSuccess=true;
            state.user=action.payload;
             localStorage.setItem('user', JSON.stringify(action.payload))
        })
        .addCase(updateProfile.rejected,(state,action)=>{
            state.isProfileLoading = false
            state.isError=true;
            state.message=action.payload;
            
        })
    }
})


export const {reset}=authSlice.actions;
export default authSlice.reducer
