export const APP_ENV = {
  apiBaseUrl:
    import.meta.env.VITE_API_URL ??
    import.meta.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000/api/v1',
  staticApiToken:
    import.meta.env.VITE_API_TOKEN ??
    import.meta.env.NEXT_PUBLIC_API_TOKEN ??
    'adpilot-demo-token',
} as const;
