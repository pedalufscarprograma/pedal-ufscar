import axios from 'axios';

const PRODUCTION_API_URL =
  'https://pedal-ufscar-backend-diug.onrender.com';

export function resolveApiBaseUrl(): string {
  const configuredUrl = import.meta.env.VITE_API_URL;
  if (!configuredUrl) {
    return PRODUCTION_API_URL;
  }

  const isLocalConfigured =
    configuredUrl.includes('localhost') ||
    configuredUrl.includes('127.0.0.1');
  const isBrowserOnRemoteHost =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  if (isLocalConfigured && isBrowserOnRemoteHost) {
    return PRODUCTION_API_URL;
  }

  return configuredUrl;
}

export const api = axios.create({
  baseURL: resolveApiBaseUrl(),
});

api.interceptors.request.use((config) => {
  const adminToken = localStorage.getItem('@pedal_token');
  const publicToken = localStorage.getItem('public_access_token');

  const isPublicRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/public');

  const token = isPublicRoute
    ? publicToken || adminToken
    : adminToken || publicToken;

  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});
