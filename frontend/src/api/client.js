import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 300000, // 5 minutes timeout for CPU neural video processing
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    let message = 'An unexpected error occurred';
    if (error.response) {
      const detail = error.response.data?.detail;
      if (typeof detail === 'string') {
        message = detail;
      } else if (Array.isArray(detail)) {
        message = detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
      } else if (detail) {
        message = JSON.stringify(detail);
      } else {
        message = `Server returned error code ${error.response.status}`;
      }
    } else if (error.request) {
      message = 'Could not connect to the backend server. Please verify the FastAPI server is running on ' + API_BASE_URL;
    } else {
      message = error.message || message;
    }
    return Promise.reject(new Error(message));
  }
);
